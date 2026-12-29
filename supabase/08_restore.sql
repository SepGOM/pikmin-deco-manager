-- 이전 기록 복원. 01~07 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
--
-- 01은 바뀔 때마다 직전 기록을 남겨서, 칩을 몇 번 누르면 5칸이 방금 것들로 찬다.
-- 여기서부터는 30분 넘게 바뀌지 않은 기록(= 한 번 입력을 마친 상태)만 남긴다.

begin;

-- 복원 화면에 보여 줄 "그 기록을 마지막으로 바꾼 때"(saved_at은 이전 기록으로 옮긴 때다)와 기록 형식
alter table public.record_history add column if not exists written_at timestamptz;
alter table public.record_history add column if not exists schema_version int not null default 1;

-- 지금 기록을 이전 기록으로 남기고 계정마다 최근 5개만 둔다.
-- 값이 같은 이전 기록은 하나로 합치고, 시각은 그 값을 처음 만든 때를 둔다
create or replace function private.keep_history(p_uid uuid, p_slot int)
returns void language sql security definer set search_path = '' as $$
  with cur as (
    select * from public.records where user_id = p_uid and slot = p_slot
  ), same as (
    delete from public.record_history h using cur r
    where h.user_id = p_uid and h.slot = p_slot
      and h.state = r.state and h.wait = r.wait and h.schema_version = r.schema_version
    returning coalesce(h.written_at, h.saved_at) as at
  )
  insert into public.record_history (user_id, slot, state, wait, rev, schema_version, written_at)
  select r.user_id, r.slot, r.state, r.wait, r.rev, r.schema_version,
         least(r.updated_at, (select min(s.at) from same s))
  from cur r;
  delete from public.record_history h
  where h.user_id = p_uid and h.slot = p_slot and h.id not in (
    select k.id from public.record_history k
    where k.user_id = p_uid and k.slot = p_slot order by k.id desc limit 5);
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
      if old.updated_at <= now() - interval '30 minutes' then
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

-- 고른 이전 기록으로 바꾼다. 바꾸기 전 기록은 시간에 상관없이 남겨 다시 돌아올 수 있게 한다
create or replace function public.restore_record(p_history_id bigint, p_expected_rev bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  picked public.record_history%rowtype;
  old public.records%rowtype;
begin
  if uid is null or not private.signup_complete(uid) then raise exception 'signup_required'; end if;
  select * into picked from public.record_history where id = p_history_id and user_id = uid;
  if not found then raise exception 'history_not_found'; end if;
  select * into old from public.records where user_id = uid and slot = picked.slot for update;
  if not found or old.rev <> p_expected_rev then raise exception 'rev_conflict'; end if;

  perform private.keep_history(uid, picked.slot);
  update public.records
  set state = picked.state, wait = picked.wait, schema_version = picked.schema_version, rev = old.rev + 1, updated_at = now()
  where user_id = uid and slot = picked.slot;
  return old.rev + 1;
end $$;

revoke execute on function private.keep_history(uuid, int) from public, anon, authenticated;
revoke execute on function public.restore_record(bigint, bigint) from public, anon;
grant execute on function public.restore_record(bigint, bigint) to authenticated;

commit;
