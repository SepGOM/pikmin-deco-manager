-- 데코 도감 DB: 테이블, 접근 규칙, 함수, 집계 (설계_DB.md)
-- Supabase SQL Editor에서 새 프로젝트에 한 번 실행한다. 전체가 한 묶음이라 중간에 실패하면 아무것도 남지 않는다.

begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------- 테이블 ----------

create table public.profiles (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  age_confirmed_at timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now()
);

create table public.consents (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind    text not null check (kind in ('terms','privacy','overseas','stats')),
  version text not null check (length(version) between 1 and 20),
  agreed  boolean not null,
  at      timestamptz not null default now()
);
create index consents_latest on public.consents (user_id, kind, id desc);

create table public.game_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot    int  not null check (slot between 1 and 20),
  name    text not null default '' check (length(name) <= 12),
  multi   boolean not null default false,
  primary key (user_id, slot)
);

create table public.records (
  user_id        uuid not null,
  slot           int  not null,
  state          jsonb not null default '{}' check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 500000),
  wait           jsonb not null default '{}' check (jsonb_typeof(wait) = 'object' and pg_column_size(wait) < 200000),
  rev            bigint not null default 1,
  schema_version int not null default 1,
  updated_at     timestamptz not null default now(),
  primary key (user_id, slot),
  foreign key (user_id, slot) references public.game_accounts(user_id, slot) on delete cascade
);

create table public.record_history (
  id       bigint generated always as identity primary key,
  user_id  uuid not null,
  slot     int  not null,
  state    jsonb not null,
  wait     jsonb not null,
  rev      bigint not null,
  saved_at timestamptz not null default now(),
  foreign key (user_id, slot) references public.records(user_id, slot) on delete cascade
);
create index record_history_owner on public.record_history (user_id, slot, id desc);

create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  count   int  not null default 0 check (count >= 0),
  primary key (user_id, day)
);

-- 통계의 기준 목록. 02_catalog.sql이 채운다
create table private.catalog_combos (
  item_id         text not null,
  color           text not null,
  slot            int  not null default 0,
  name            text not null,
  group_name      text not null,
  section         text not null,
  is_rare         boolean not null,
  catalog_version int  not null,
  primary key (item_id, color, slot)
);

create table private.stats_daily (
  day         date not null,
  metric      text not null,
  item_id     text not null default '',
  color       text not null default '',
  slot        int  not null default 0,
  value       numeric not null,
  sample_size int not null,
  primary key (day, metric, item_id, color, slot)
);

-- ---------- 가입을 마쳤는지 ----------

create function private.signup_complete(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.user_id = p_user)
     and (
       select count(*) = 3 from (
         select distinct on (c.kind) c.agreed from public.consents c
         where c.user_id = p_user and c.kind in ('terms','privacy','overseas')
         order by c.kind, c.id desc
       ) latest where latest.agreed
     );
$$;

-- RLS 정책이 부르는 함수. 다른 사람의 가입 여부는 알 수 없게 본인 것만 답한다
create function public.my_signup_complete() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.signup_complete((select auth.uid()));
$$;

-- ---------- RLS와 권한 ----------

alter table public.profiles       enable row level security;
alter table public.consents       enable row level security;
alter table public.game_accounts  enable row level security;
alter table public.records        enable row level security;
alter table public.record_history enable row level security;
alter table public.ai_usage       enable row level security;
alter table private.catalog_combos enable row level security;
alter table private.stats_daily    enable row level security;

-- 프로젝트 설정과 상관없이 같은 결과가 되도록 모두 거둔 뒤 필요한 것만 준다
revoke all on public.profiles, public.consents, public.game_accounts, public.records,
  public.record_history, public.ai_usage from anon, authenticated;
revoke all on private.catalog_combos, private.stats_daily from anon, authenticated;

grant select on public.profiles, public.consents, public.records, public.record_history, public.ai_usage to authenticated;
grant select, insert, update, delete on public.game_accounts to authenticated;
grant all on public.profiles, public.consents, public.game_accounts, public.records,
  public.record_history, public.ai_usage to service_role;

create policy own_select on public.profiles       for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.consents       for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.records        for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.record_history for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.ai_usage       for select to authenticated using (user_id = (select auth.uid()));

create policy own_select on public.game_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on public.game_accounts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.my_signup_complete());
create policy own_update on public.game_accounts for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.my_signup_complete());
create policy own_delete on public.game_accounts for delete to authenticated using (user_id = (select auth.uid()));

-- ---------- 앱이 부르는 함수 ----------
-- 시각, rev, 이전 기록처럼 앱이 마음대로 정하면 안 되는 값은 여기서만 쓴다

create function public.complete_signup(p_age_ok boolean, p_version text, p_stats boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_age_ok is not true then raise exception 'age_required'; end if;
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;
  insert into public.consents (user_id, kind, version, agreed)
  values (uid, 'terms', p_version, true), (uid, 'privacy', p_version, true),
         (uid, 'overseas', p_version, true), (uid, 'stats', p_version, coalesce(p_stats, false));
end $$;

create function public.set_stats_consent(p_agreed boolean, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not private.signup_complete(uid) then raise exception 'signup_required'; end if;
  insert into public.consents (user_id, kind, version, agreed) values (uid, 'stats', p_version, p_agreed);
end $$;

-- 앱을 열 때 부른다(활성 사용자, 미접속 계정 판단)
create function public.touch_seen() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_seen_at = now() where user_id = (select auth.uid());
$$;

-- p_expected_rev: 서버에 기록이 없다고 알면 0, 있으면 내려받았던 rev.
-- 다르면 덮어쓰지 않고 'rev_conflict'로 실패한다
create function public.save_record(p_slot int, p_state jsonb, p_wait jsonb, p_expected_rev bigint, p_schema_version int)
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
      insert into public.record_history (user_id, slot, state, wait, rev)
      values (uid, p_slot, old.state, old.wait, old.rev);
      delete from public.record_history h
      where h.user_id = uid and h.slot = p_slot and h.id not in (
        select k.id from public.record_history k
        where k.user_id = uid and k.slot = p_slot order by k.id desc limit 5);
      new_rev := old.rev + 1;
      update public.records
      set state = p_state, wait = p_wait, rev = new_rev, schema_version = p_schema_version, updated_at = now()
      where user_id = uid and slot = p_slot;
    end if;
  end if;

  update public.profiles set last_seen_at = now() where user_id = uid;
  return new_rev;
end $$;

-- 탈퇴. 모든 행이 함께 지워진다
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  delete from auth.users where id = uid;
end $$;

-- ---------- 집계(운영자만) ----------

create function private.aggregate_daily() returns void
language plpgsql security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'Asia/Seoul')::date;
  n int;
begin
  delete from private.stats_daily where day = d;

  insert into private.stats_daily (day, metric, value, sample_size)
  select d, m.metric, count(p.user_id), (select count(*) from public.profiles)
  from (values ('active_1d', 1), ('active_7d', 7), ('active_30d', 30)) m(metric, days)
  left join public.profiles p on p.last_seen_at > now() - make_interval(days => m.days)
  group by m.metric;

  -- 대상: 통계에 동의했고 본계정 기록이 있는 사람
  drop table if exists pg_temp.subjects;
  create temp table subjects on commit drop as
  select r.user_id, r.state from public.records r
  where r.slot = 1 and r.state <> '{}'::jsonb
    and (select c.agreed from public.consents c
         where c.user_id = r.user_id and c.kind = 'stats' order by c.id desc limit 1);
  select count(*) into n from subjects;
  if n = 0 then return; end if;

  -- 사람 × 칸: 수집했는지. 키는 itemId::color 또는 itemId::color::번호
  drop table if exists pg_temp.owned;
  create temp table owned on commit drop as
  select s.user_id, c.item_id, c.color, c.slot, c.is_rare,
         (coalesce(case when jsonb_typeof(s.state -> k.key) = 'number' then (s.state ->> k.key)::numeric end, 0) > 0
          or s.state ? (k.key || '::seen')) as has
  from subjects s
  cross join private.catalog_combos c
  cross join lateral (
    select c.item_id || '::' || c.color ||
      case when exists (select 1 from private.catalog_combos x
                        where x.item_id = c.item_id and x.color = c.color and x.slot > 0)
           then '::' || c.slot else '' end as key
  ) k;

  insert into private.stats_daily (day, metric, item_id, color, slot, value, sample_size)
  select d, 'own_rate', o.item_id, o.color, o.slot, round(avg(o.has::int), 4), n
  from owned o group by o.item_id, o.color, o.slot;

  insert into private.stats_daily (day, metric, item_id, value, sample_size)
  select d, 'rare_rate', p.item_id, round(avg(p.any_has::int), 4), n
  from (select user_id, item_id, bool_or(has) as any_has from owned where is_rare group by user_id, item_id) p
  group by p.item_id;

  insert into private.stats_daily (day, metric, item_id, value, sample_size)
  select d, 'remaining_avg', p.item_id, round(avg(p.missing), 4), n
  from (select user_id, item_id, count(*) filter (where not has) as missing from owned group by user_id, item_id) p
  group by p.item_id;
end $$;

-- 가입을 마치지 않고 24시간이 지난 계정
create function private.cleanup_unfinished() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users u
  where u.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.profiles p where p.user_id = u.id);
$$;

-- ---------- 함수 실행 권한 ----------

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.my_signup_complete(), public.complete_signup(boolean, text, boolean),
  public.set_stats_consent(boolean, text), public.touch_seen(),
  public.save_record(int, jsonb, jsonb, bigint, int), public.delete_my_account()
  from public, anon;
grant execute on function
  public.my_signup_complete(), public.complete_signup(boolean, text, boolean),
  public.set_stats_consent(boolean, text), public.touch_seen(),
  public.save_record(int, jsonb, jsonb, bigint, int), public.delete_my_account()
  to authenticated;

commit;
