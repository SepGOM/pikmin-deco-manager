-- 이전 기록을 남기는 때와 보관 방식을 바꾸고, 직접 저장을 더한다. 01~08 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
-- 08을 나중에 다시 실행하면 이 파일의 함수가 옛것으로 바뀌므로 09도 다시 실행한다.
--
-- 자동(auto): 5분 넘게 쉬었다가 바꿀 때, 또는 마지막으로 남긴 지 15분이 지난 뒤 바꿀 때 바꾸기 전 기록을 남긴다.
--             최근 5개에 더해, 오늘을 뺀 최근 5일은 날마다 마지막 것 하나를 남긴다(날짜는 한국 시각).
-- 직접(pin):  계정마다 3개까지. 자동 기록에 밀려나지 않는다.

begin;

alter table public.record_history add column if not exists kind text not null default 'auto'
  check (kind in ('auto', 'pin'));

create or replace function private.keep_history(p_uid uuid, p_slot int)
returns void language sql security definer set search_path = '' as $$
  with cur as (
    select * from public.records where user_id = p_uid and slot = p_slot
  ), same as (
    delete from public.record_history h using cur r
    where h.user_id = p_uid and h.slot = p_slot and h.kind = 'auto'
      and h.state = r.state and h.wait = r.wait and h.schema_version = r.schema_version
    returning coalesce(h.written_at, h.saved_at) as at
  )
  insert into public.record_history (user_id, slot, state, wait, rev, schema_version, written_at)
  select r.user_id, r.slot, r.state, r.wait, r.rev, r.schema_version,
         least(r.updated_at, (select min(s.at) from same s))
  from cur r;

  delete from public.record_history h
  where h.user_id = p_uid and h.slot = p_slot and h.kind = 'auto'
    and h.id not in (
      select k.id from public.record_history k
      where k.user_id = p_uid and k.slot = p_slot and k.kind = 'auto' order by k.id desc limit 5)
    and h.id not in (
      select d.id from (
        select distinct on (x.day) x.id, x.day from (
          select k.id, coalesce(k.written_at, k.saved_at) as at,
                 (coalesce(k.written_at, k.saved_at) at time zone 'Asia/Seoul')::date as day
          from public.record_history k
          where k.user_id = p_uid and k.slot = p_slot and k.kind = 'auto'
        ) x
        where x.day < (now() at time zone 'Asia/Seoul')::date
        order by x.day desc, x.at desc, x.id desc
        limit 5
      ) d);
$$;

create or replace function public.save_record(p_slot int, p_state jsonb, p_wait jsonb, p_expected_rev bigint, p_schema_version int)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  old public.records%rowtype;
  new_rev bigint;
begin
  if uid is null or not private.signup_complete(uid) then raise exception 'signup_required'; end if;

  select * into old from public.records where user_id = uid and slot = p_slot for update;
  if not found then
    if p_expected_rev <> 0 then raise exception 'rev_conflict'; end if;
    insert into public.game_accounts (user_id, slot) values (uid, p_slot) on conflict do nothing;
    begin
      insert into public.records (user_id, slot, state, wait, schema_version)
      values (uid, p_slot, p_state, p_wait, p_schema_version);
    exception when unique_violation then raise exception 'rev_conflict';
    end;
    new_rev := 1;
  else
    if old.rev <> p_expected_rev then raise exception 'rev_conflict'; end if;
    new_rev := old.rev;
    if old.state is distinct from p_state or old.wait is distinct from p_wait
       or old.schema_version is distinct from p_schema_version then
      if old.updated_at <= now() - interval '5 minutes' or not exists (
           select 1 from public.record_history h
           where h.user_id = uid and h.slot = p_slot and h.kind = 'auto'
             and h.saved_at > now() - interval '15 minutes') then
        perform private.keep_history(uid, p_slot);
      end if;
      new_rev := old.rev + 1;
      update public.records
      set state = p_state, wait = p_wait, rev = new_rev, schema_version = p_schema_version, updated_at = now()
      where user_id = uid and slot = p_slot;
    end if;
  end if;

  update public.profiles set last_seen_at = now() where user_id = uid;
  return new_rev;
end $$;

-- 지금 기록을 직접 저장한다. 'saved' 저장함, 'same' 같은 값이 이미 있음, 'full' 3칸이 다 참(p_replace면 가장 오래된 것을 바꾼다)
create or replace function public.pin_record(p_slot int, p_expected_rev bigint, p_replace boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.records%rowtype;
begin
  if uid is null or not private.signup_complete(uid) then raise exception 'signup_required'; end if;
  select * into cur from public.records where user_id = uid and slot = p_slot for update;
  if not found or cur.rev is distinct from p_expected_rev then raise exception 'rev_conflict'; end if;

  if exists (select 1 from public.record_history h
             where h.user_id = uid and h.slot = p_slot and h.kind = 'pin'
               and h.state = cur.state and h.wait = cur.wait and h.schema_version = cur.schema_version) then
    return 'same';
  end if;
  if (select count(*) from public.record_history h
      where h.user_id = uid and h.slot = p_slot and h.kind = 'pin') >= 3 then
    if not coalesce(p_replace, false) then return 'full'; end if;
    delete from public.record_history where id = (
      select min(h.id) from public.record_history h
      where h.user_id = uid and h.slot = p_slot and h.kind = 'pin');
  end if;
  insert into public.record_history (user_id, slot, state, wait, rev, schema_version, written_at, kind)
  values (uid, p_slot, cur.state, cur.wait, cur.rev, cur.schema_version, cur.updated_at, 'pin');
  return 'saved';
end $$;

-- 직접 저장한 것 하나를 지운다. 자동 기록은 지울 수 없다
create or replace function public.unpin_record(p_history_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not private.signup_complete(uid) then raise exception 'signup_required'; end if;
  delete from public.record_history where id = p_history_id and user_id = uid and kind = 'pin';
  if not found then raise exception 'history_not_found'; end if;
end $$;

revoke execute on function private.keep_history(uuid, int) from public, anon, authenticated;
revoke execute on function public.pin_record(int, bigint, boolean) from public, anon;
grant execute on function public.pin_record(int, bigint, boolean) to authenticated;
revoke execute on function public.unpin_record(bigint) from public, anon;
grant execute on function public.unpin_record(bigint) to authenticated;

commit;
