-- 운영자 함수 접근 시험. 01, 02, 08, 05를 넣은 dev에서만 실행한다.
-- 끝은 항상 "오류"로 끝난다. 그래야 시험용 사용자와 통계가 모두 되돌려진다.
--   성공: ERROR: ALL_PASSED (n개 통과)
--   실패: ERROR: FAIL: 어떤 항목

do $test$
declare
  a uuid := '00000000-0000-4000-8000-0000000000aa'; -- 운영자
  b uuid := '00000000-0000-4000-8000-0000000000bb'; -- 일반 사용자
  oauth_a text; password_a text; oauth_b text;
  passed int := 0;
  n int;
  res jsonb;
  q text;
  u uuid;
  i int;
  st jsonb;
begin
  oauth_a    := json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'oauth')))::text;
  password_a := json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'password')))::text;
  oauth_b    := json_build_object('sub', b, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'oauth')))::text;

  insert into auth.users (id, email) values (a, 'ops-a@example.invalid'), (b, 'ops-b@example.invalid');
  insert into public.profiles (user_id) values (a), (b);
  insert into private.admins (user_id) values (a);

  -- 비로그인은 함수를 부를 수 없다
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  begin
    perform public.admin_dashboard();
    raise exception 'FAIL: 비로그인이 조회함';
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.is_admin();
    raise exception 'FAIL: 비로그인이 운영자 여부를 물음';
  exception when insufficient_privilege then passed := passed + 1;
  end;
  reset role;

  -- 일반 사용자(Google 로그인)는 거절
  perform set_config('request.jwt.claims', oauth_b, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;
  if public.is_admin() is not false then raise exception 'FAIL: 일반 사용자를 운영자로 답함'; end if;
  passed := passed + 1;
  begin
    perform public.admin_dashboard();
    raise exception 'FAIL: 일반 사용자가 조회함';
  exception when others then
    if sqlerrm not like '%not_admin%' then raise; end if;
  end;
  passed := passed + 1;

  -- 운영자 목록과 통계 표는 직접 읽거나 쓸 수 없다
  foreach q in array array[
    'select * from private.admins',
    format('insert into private.admins (user_id) values (%L)', b),
    'select * from private.stats_daily',
    'select private.aggregate_members()',
    'select private.saved_on(current_date)',
    'select private.aggregate_collection()'
  ] loop
    begin
      execute q;
      raise exception 'FAIL: 막혀야 하는데 됨: %', q;
    exception when insufficient_privilege then passed := passed + 1;
    end;
  end loop;
  reset role;

  -- 운영자라도 비밀번호 로그인은 거절
  perform set_config('request.jwt.claims', password_a, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  if public.is_admin() is not false then raise exception 'FAIL: 비밀번호 로그인을 운영자로 답함'; end if;
  passed := passed + 1;
  begin
    perform public.admin_dashboard();
    raise exception 'FAIL: 비밀번호 로그인으로 조회함';
  exception when others then
    if sqlerrm not like '%not_admin%' then raise; end if;
  end;
  passed := passed + 1;
  reset role;

  -- 대상이 적은 데코 통계는 빠지고, 5명 이상만 나온다
  delete from private.stats_daily;
  insert into private.stats_daily (day, metric, item_id, color, slot, value, sample_size)
  select '2000-01-01', 'own_rate', c.item_id, c.color, c.slot, 0.5,
         case when row_number() over (order by c.item_id, c.color, c.slot) = 1 then 5 else 4 end
  from (select * from private.catalog_combos order by item_id, color, slot limit 3) c;
  perform private.aggregate_members();
  perform private.aggregate_members(); -- 같은 날 두 번 불러도 된다

  perform set_config('request.jwt.claims', oauth_a, true);
  set local role authenticated;
  if public.is_admin() is not true then raise exception 'FAIL: 운영자를 아니라고 답함'; end if;
  passed := passed + 1;
  res := public.admin_dashboard();
  reset role;

  if jsonb_array_length(res -> 'own_rate') <> 1 then
    raise exception 'FAIL: 대상 5명 미만 숨김 (%개)', jsonb_array_length(res -> 'own_rate');
  end if;
  passed := passed + 1;
  select count(*) into n from private.stats_daily where metric in ('members', 'stats_agreed');
  if n <> 2 or (res #>> '{now,members}')::int < 2 then raise exception 'FAIL: 가입자 지표'; end if;
  passed := passed + 1;

  -- 응답에 사용자 ID와 이메일이 없다
  if res::text ~ '[0-9a-f]{8}-[0-9a-f]{4}-' or res::text like '%@%' then
    raise exception 'FAIL: 응답에 개인 정보가 있음';
  end if;
  passed := passed + 1;

  -- 대시보드: 동의하고 본계정 기록이 있는 5명(한 명은 전부 모음)과 동의하지 않은 1명
  select jsonb_object_agg(c.item_id || '::' || c.color ||
           case when exists (select 1 from private.catalog_combos x
                             where x.item_id = c.item_id and x.color = c.color and x.slot > 0)
                then '::' || c.slot else '' end, 1) into st
  from private.catalog_combos c;
  for i in 1..6 loop
    u := ('00000000-0000-4000-8000-00000000010' || i)::uuid;
    insert into auth.users (id, email) values (u, 'ops-' || i || '@example.invalid');
    insert into public.profiles (user_id, created_at) values (u, now() - interval '30 days');
    insert into public.consents (user_id, kind, version, agreed) values (u, 'stats', 'test', i <= 5);
    insert into public.game_accounts (user_id, slot) values (u, 1);
    insert into public.records (user_id, slot, state)
    values (u, 1, case when i = 1 then st else jsonb_build_object('none', 1) end);
  end loop;
  update public.profiles set last_seen_at = now() - interval '20 days' where user_id = u; -- 6번은 요즘 안 들어옴
  delete from private.stats_daily;
  insert into private.stats_daily (day, metric, value, sample_size)
  values ((now() at time zone 'Asia/Seoul')::date - 7, 'members', 3, 3);
  perform private.aggregate_members();
  perform private.aggregate_collection();
  perform private.aggregate_collection(); -- 같은 날 두 번 불러도 된다

  set local role authenticated;
  res := public.admin_dashboard();
  reset role;

  if (res #>> '{completion,sample_size}')::int < 5
     or (select sum(v::numeric) from jsonb_array_elements_text(res #> '{completion,buckets}') v)
        <> (res #>> '{completion,sample_size}')::int
     or (res #>> '{completion,buckets,4}')::int < 1 or (res #>> '{completion,buckets,0}')::int < 4 then
    raise exception 'FAIL: 완성률 구간 %', res -> 'completion';
  end if;
  passed := passed + 1;
  select count(*) into n from (select distinct section, group_name from private.catalog_combos) g;
  if jsonb_array_length(res -> 'groups') <> n
     or exists (select 1 from jsonb_array_elements(res -> 'groups') g
                where (g ->> 'value')::numeric not between 0 and 1 or g ->> 'section' not in ('locations', 'specialGroups')) then
    raise exception 'FAIL: 분류별 평균';
  end if;
  passed := passed + 1;
  if (res #>> '{week_ago,members}')::int <> 3 then raise exception 'FAIL: 7일 전 값'; end if;
  passed := passed + 1;
  if (res #>> '{funnel,joined}')::int < (res #>> '{funnel,saved}')::int
     or (res #>> '{funnel,saved}')::int < (res #>> '{funnel,active}')::int
     or (res #>> '{funnel,saved}')::int - (res #>> '{funnel,active}')::int < 1 then
    raise exception 'FAIL: 이탈 단계 %', res -> 'funnel';
  end if;
  passed := passed + 1;
  -- 30일 전에 가입한 6명의 주만 나오고, 방금 가입한 a·b의 이번 주는 빠진다
  if not exists (select 1 from jsonb_array_elements(res -> 'cohorts') c
                 where (c ->> 'size')::int >= 6 and (c ->> 'size')::int > (c ->> 'active')::int)
     or exists (select 1 from jsonb_array_elements(res -> 'cohorts') c
                where (now() at time zone 'Asia/Seoul')::date - ((c ->> 'week')::date + 6) <= 7) then
    raise exception 'FAIL: 가입 주별 %', res -> 'cohorts';
  end if;
  passed := passed + 1;
  if res::text ~ '[0-9a-f]{8}-[0-9a-f]{4}-' or res::text like '%@%' then
    raise exception 'FAIL: 응답에 개인 정보가 있음';
  end if;
  passed := passed + 1;
  if not exists (select 1 from jsonb_array_elements(res -> 'daily') d
                 where d ->> 'metric' = 'saved_1d' and (d ->> 'day')::date = (now() at time zone 'Asia/Seoul')::date
                   and (d ->> 'value')::int >= 6) then
    raise exception 'FAIL: 오늘 저장한 사람';
  end if;
  passed := passed + 1;
  -- 어제 저장: 1번은 그 뒤 저장이 없고, 2번은 오늘 또 저장해 어제 것이 이전 기록에 남았다
  update public.records set updated_at = now() - interval '1 day' where user_id = '00000000-0000-4000-8000-000000000101';
  insert into public.record_history (user_id, slot, state, wait, rev, schema_version, written_at)
  select user_id, slot, state, wait, rev, schema_version, now() - interval '1 day'
  from public.records where user_id = '00000000-0000-4000-8000-000000000102';
  perform private.aggregate_members();
  select value into n from private.stats_daily
  where metric = 'saved_1d' and day = (now() at time zone 'Asia/Seoul')::date - 1;
  if n is distinct from 2 then raise exception 'FAIL: 어제 저장한 사람 %', n; end if;
  passed := passed + 1;
  delete from public.record_history where user_id = '00000000-0000-4000-8000-000000000102';
  perform private.aggregate_members();
  select value into n from private.stats_daily
  where metric = 'saved_1d' and day = (now() at time zone 'Asia/Seoul')::date - 1;
  if n is distinct from 2 then raise exception 'FAIL: 센 값이 줄어듦 %', n; end if;
  passed := passed + 1;
  update private.stats_daily set sample_size = 4 where metric in ('completion_bucket', 'group_rate');
  set local role authenticated;
  res := public.admin_dashboard();
  reset role;
  if jsonb_array_length(res -> 'groups') <> 0 or jsonb_array_length(res #> '{completion,buckets}') <> 0 then
    raise exception 'FAIL: 대상 5명 미만인데 수집 통계가 나옴';
  end if;
  passed := passed + 1;

  -- 해제하면 바로 거절
  delete from private.admins where user_id = a;
  set local role authenticated;
  begin
    perform public.admin_dashboard();
    raise exception 'FAIL: 해제한 뒤에도 조회함';
  exception when others then
    if sqlerrm not like '%not_admin%' then raise; end if;
  end;
  passed := passed + 1;
  reset role;

  raise exception 'ALL_PASSED (%개 통과)', passed;
end
$test$;
