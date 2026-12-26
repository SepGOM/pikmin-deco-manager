-- 운영자 화면(ops.html)이 읽는 함수. 설계_운영자화면.md
-- 01~03 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
--
-- 운영자 등록은 따로 한다. 본인 Google 계정으로 가입한 뒤:
--   insert into private.admins (user_id) select id from auth.users where email = '운영자 이메일';
-- 해제:
--   delete from private.admins where user_id = (select id from auth.users where email = '운영자 이메일');

begin;

create table if not exists private.admins (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table private.admins enable row level security;
revoke all on private.admins from public, anon, authenticated;

-- 가입자 수와 통계 동의 수의 추이. aggregate_daily가 그날 행을 지우고 다시 쓰므로 그 뒤에 돌린다
create or replace function private.aggregate_members() returns void
language sql security definer set search_path = '' as $$
  insert into private.stats_daily (day, metric, value, sample_size)
  select (now() at time zone 'Asia/Seoul')::date, m.metric, m.value,
         (select count(*) from public.profiles)
  from (
    select 'members' as metric, count(*) as value from public.profiles
    union all
    select 'stats_agreed', count(*) from (
      select distinct on (c.user_id) c.agreed from public.consents c
      where c.kind = 'stats' order by c.user_id, c.id desc) latest
    where latest.agreed
  ) m
  on conflict (day, metric, item_id, color, slot)
  do update set value = excluded.value, sample_size = excluded.sample_size;
$$;
revoke execute on function private.aggregate_members() from public, anon, authenticated;

-- 운영자로 등록된 계정의 Google(oauth) 로그인인가. 운영자 함수와 앱의 버튼이 같은 기준을 쓴다
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins a where a.user_id = (select auth.uid()))
     and exists (select 1 from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) m
                 where m ->> 'method' = 'oauth');
$$;
revoke execute on function private.is_admin() from public, anon, authenticated;

-- 앱 설정의 "운영자 화면" 버튼을 보일지 묻는다. 본인 것만 답한다
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin();
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 합계만 돌려준다. 이메일, 사용자 ID, 닉네임, 개인 기록은 넣지 않는다
create or replace function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  min_sample constant int := 5; -- 대상이 이보다 적으면 데코 통계를 보내지 않는다
  today date := (now() at time zone 'Asia/Seoul')::date;
  stats_day date;
begin
  if not private.is_admin() then raise exception 'not_admin'; end if;

  select max(day) into stats_day from private.stats_daily where metric = 'own_rate';

  return jsonb_build_object(
    'now', jsonb_build_object(
      'members', (select count(*) from public.profiles),
      'stats_agreed', (select count(*) from (
          select distinct on (c.user_id) c.agreed from public.consents c
          where c.kind = 'stats' order by c.user_id, c.id desc) latest where latest.agreed),
      'saved', (select count(distinct r.user_id) from public.records r where r.state <> '{}'::jsonb),
      'active_1d', (select count(*) from public.profiles where last_seen_at > now() - interval '1 day'),
      'active_7d', (select count(*) from public.profiles where last_seen_at > now() - interval '7 days'),
      'active_30d', (select count(*) from public.profiles where last_seen_at > now() - interval '30 days')),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', s.day, 'metric', s.metric, 'value', s.value)
                order by s.day, s.metric), '[]'::jsonb)
              from private.stats_daily s
              where s.metric in ('active_1d', 'active_7d', 'active_30d', 'members', 'stats_agreed')
                and s.day > today - 30),
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'value', x.n) order by x.day), '[]'::jsonb)
                from (select (created_at at time zone 'Asia/Seoul')::date as day, count(*) as n
                      from public.profiles group by 1) x
                where x.day > today - 30),
    'today', today,
    'stats_day', stats_day,
    'sample_size', (select max(sample_size) from private.stats_daily where day = stats_day and metric = 'own_rate'),
    'min_sample', min_sample,
    'own_rate', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', c.name, 'group', c.group_name, 'section', c.section,
                    'color', s.color, 'slot', s.slot, 'rare', c.is_rare, 'value', s.value)
                    order by s.value, s.item_id, s.color, s.slot), '[]'::jsonb)
                 from private.stats_daily s
                 join private.catalog_combos c using (item_id, color, slot)
                 where s.day = stats_day and s.metric = 'own_rate' and s.sample_size >= min_sample),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', c.name, 'group', c.group_name, 'section', c.section,
                    'metric', s.metric, 'value', s.value)
                    order by s.metric, s.value desc, s.item_id), '[]'::jsonb)
              from private.stats_daily s
              join (select distinct item_id, name, group_name, section from private.catalog_combos) c using (item_id)
              where s.day = stats_day and s.metric in ('rare_rate', 'remaining_avg') and s.sample_size >= min_sample)
  );
end $$;

revoke execute on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;

-- 19:20 UTC = 한국 04:20 (집계 04:10 다음). pg_cron이 없는 모의 DB에서는 건너뛴다
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('decodex-aggregate-members', '20 19 * * *', 'select private.aggregate_members()');
  end if;
end $$;

commit;
