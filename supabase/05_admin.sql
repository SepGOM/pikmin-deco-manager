-- 운영자 화면(ops.html)이 읽는 함수. 설계_운영자화면.md
-- 01~03과 08 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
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

-- 그날(한국 날짜) 기록을 저장한 사람 수. 따로 적어 두지 않고 이미 남아 있는 저장 시각에서 센다.
-- 기록에는 마지막 저장 시각만 있지만, 다음 날 또 저장하면 그전 상태가 이전 기록에 남아 그날도 셀 수 있다
create or replace function private.saved_on(p_day date) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(distinct t.user_id) from (
    select r.user_id, r.updated_at as at from public.records r
    union all
    select h.user_id, h.written_at from public.record_history h
    union all
    select h.user_id, h.saved_at from public.record_history h
  ) t
  where (t.at at time zone 'Asia/Seoul')::date = p_day;
$$;
revoke execute on function private.saved_on(date) from public, anon, authenticated;

-- 가입자, 통계 동의, 기록 저장한 사람 수의 추이. aggregate_daily가 그날 행을 지우고 다시 쓰므로 그 뒤에 돌린다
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
    union all
    select 'saved', count(distinct r.user_id) from public.records r where r.state <> '{}'::jsonb
  ) m
  on conflict (day, metric, item_id, color, slot)
  do update set value = excluded.value, sample_size = excluded.sample_size;

  -- 날짜별 저장한 사람(오늘은 빼고, 첫 가입일부터). 이전 기록은 오래되면 정리되므로 이미 센 값보다 줄이지 않는다
  insert into private.stats_daily (day, metric, value, sample_size)
  select g.day, 'saved_1d', private.saved_on(g.day), (select count(*) from public.profiles)
  from (select (now() at time zone 'Asia/Seoul')::date - n as day from generate_series(1, 30) n) g
  where g.day >= (select min(p.created_at at time zone 'Asia/Seoul')::date from public.profiles p)
  on conflict (day, metric, item_id, color, slot)
  do update set value = greatest(private.stats_daily.value, excluded.value), sample_size = excluded.sample_size;
$$;
revoke execute on function private.aggregate_members() from public, anon, authenticated;

-- 완성률 분포와 분류별 평균. 대상과 '모았는지' 판정은 aggregate_daily와 같게 둔다.
-- completion_bucket: slot = 구간(0~4, 20%씩), value = 인원 / group_rate: item_id = 'section:group_name'
create or replace function private.aggregate_collection() returns void
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
begin
  delete from private.stats_daily where day = d and metric in ('completion_bucket', 'group_rate');

  with subjects as (
    select r.user_id, r.state from public.records r
    where r.slot = 1 and r.state <> '{}'::jsonb
      and (select c.agreed from public.consents c
           where c.user_id = r.user_id and c.kind = 'stats' order by c.id desc limit 1)
  ), combos as (
    select c.section, c.group_name,
           c.item_id || '::' || c.color ||
             case when bool_or(c.slot > 0) over (partition by c.item_id, c.color) then '::' || c.slot else '' end as key
    from private.catalog_combos c
  ), owned as (
    select s.user_id, k.section, k.group_name,
           (coalesce(case when jsonb_typeof(s.state -> k.key) = 'number' then (s.state ->> k.key)::numeric end, 0) > 0
            or s.state ? (k.key || '::seen')) as has
    from subjects s cross join combos k
  ), per_user as (
    select user_id, avg(has::int) as rate from owned group by user_id
  ), total as (
    select count(*)::int as n from per_user
  )
  insert into private.stats_daily (day, metric, item_id, slot, value, sample_size)
  select d, 'completion_bucket', '', b.slot,
         (select count(*) from per_user p where least(floor(p.rate * 5), 4) = b.slot), t.n
  from generate_series(0, 4) b(slot) cross join total t where t.n > 0
  union all
  select d, 'group_rate', o.section || ':' || o.group_name, 0, round(avg(o.has::int), 4), t.n
  from owned o cross join total t group by o.section, o.group_name, t.n;
end $$;
revoke execute on function private.aggregate_collection() from public, anon, authenticated;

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
  comp_day date;
  comp_n int;
begin
  if not private.is_admin() then raise exception 'not_admin'; end if;

  select max(day) into stats_day from private.stats_daily where metric = 'own_rate';
  select max(day) into comp_day from private.stats_daily where metric = 'completion_bucket';
  select max(sample_size) into comp_n from private.stats_daily where day = comp_day and metric = 'completion_bucket';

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
    -- 'saved_1d'의 오늘 값은 지금까지의 수
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', s.day, 'metric', s.metric, 'value', s.value)
                order by s.day, s.metric), '[]'::jsonb)
              from (select day, metric, value from private.stats_daily
                    where metric in ('active_1d', 'active_7d', 'active_30d', 'members', 'saved_1d', 'stats_agreed')
                      and day > today - 30 and not (metric = 'saved_1d' and day = today)
                    union all
                    select today, 'saved_1d', private.saved_on(today)) s),
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'value', x.n) order by x.day), '[]'::jsonb)
                from (select (created_at at time zone 'Asia/Seoul')::date as day, count(*) as n
                      from public.profiles group by 1) x
                where x.day > today - 30),
    'today', today,
    'week_ago', (select coalesce(jsonb_object_agg(s.metric, s.value), '{}'::jsonb)
                 from private.stats_daily s
                 where s.day = today - 7 and s.metric in ('members', 'active_7d', 'saved', 'stats_agreed')),
    -- 가입 → 기록 저장 → 그중 최근 7일 접속. 뒤 단계는 앞 단계 안에서 센다
    'funnel', (select jsonb_build_object(
                  'joined', count(*),
                  'saved', count(*) filter (where x.saved),
                  'active', count(*) filter (where x.saved and x.last_seen_at > now() - interval '7 days'))
               from (select p.last_seen_at, exists (select 1 from public.records r
                            where r.user_id = p.user_id and r.state <> '{}'::jsonb) as saved
                     from public.profiles p) x),
    -- 가입한 주(월요일 시작)별 최근 7일 접속. 가입 7일 안의 사람은 저절로 접속자라, 일요일이 7일 넘게 지난 주만
    'cohorts', (select coalesce(jsonb_agg(jsonb_build_object('week', c.week, 'size', c.size, 'active', c.active)
                  order by c.week), '[]'::jsonb)
                from (select w.week, count(*) as size,
                             count(*) filter (where w.last_seen_at > now() - interval '7 days') as active
                      from (select date_trunc('week', created_at at time zone 'Asia/Seoul')::date as week, last_seen_at
                            from public.profiles) w
                      where today - (w.week + 6) > 7
                      group by w.week order by w.week desc limit 4) c),
    'completion', jsonb_build_object(
        'day', comp_day, 'sample_size', comp_n,
        'buckets', (select coalesce(jsonb_agg(s.value order by s.slot), '[]'::jsonb)
                    from private.stats_daily s
                    where s.day = comp_day and s.metric = 'completion_bucket' and s.sample_size >= min_sample)),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                  'section', split_part(s.item_id, ':', 1),
                  'name', substr(s.item_id, strpos(s.item_id, ':') + 1),
                  'value', s.value) order by s.value, s.item_id), '[]'::jsonb)
               from private.stats_daily s
               where s.day = comp_day and s.metric = 'group_rate' and s.sample_size >= min_sample),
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

-- 19:20 UTC = 한국 04:20, 19:25 = 04:25 (집계 04:10 다음). pg_cron이 없는 모의 DB에서는 건너뛴다
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('decodex-aggregate-members', '20 19 * * *', 'select private.aggregate_members()');
    perform cron.schedule('decodex-aggregate-collection', '25 19 * * *', 'select private.aggregate_collection()');
  end if;
end $$;

commit;

-- 처음 적용한 날은 아래를 한 번 실행해 채운다(안 하면 다음 날 새벽부터 보인다)
select private.aggregate_members();
select private.aggregate_collection();
