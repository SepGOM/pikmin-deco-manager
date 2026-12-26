-- 데코 게시 함수 시험. 01, 05, 06을 넣은 dev에서만 실행한다.
-- 끝은 항상 "오류"로 끝난다. 그래야 시험용 사용자와 게시본이 모두 되돌려진다(게시해 둔 것도 그대로 남는다).
--   성공: ERROR: ALL_PASSED (n개 통과)
--   실패: ERROR: FAIL: 어떤 항목

do $test$
declare
  a uuid := '00000000-0000-4000-8000-0000000000aa'; -- 운영자
  b uuid := '00000000-0000-4000-8000-0000000000bb'; -- 일반 사용자
  oauth_a text; password_a text; oauth_b text;
  passed int := 0;
  base jsonb; next jsonb; v2 jsonb;
  item jsonb;
  q text;
  t record;
begin
  oauth_a    := json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'oauth')))::text;
  password_a := json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'password')))::text;
  oauth_b    := json_build_object('sub', b, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'oauth')))::text;

  insert into auth.users (id, email) values (a, 'cat-a@example.invalid'), (b, 'cat-b@example.invalid');
  insert into private.admins (user_id) values (a);
  -- 시험하는 동안만 비운다(마지막 오류로 되돌아간다)
  delete from private.catalog_revisions;
  delete from private.catalog_released;
  delete from private.catalog_combos;
  -- 첫 게시 전에 배포돼 있던 통계 기준 목록
  insert into private.catalog_combos (item_id, color, slot, name, group_name, section, is_rare, catalog_version)
  values ('L1-0', 'red', 0, '모자', '식당', 'locations', false, 2);

  base := '{"version":2,"goal":5,
    "colors":[{"key":"빨강","hex":"#e5484d"},{"key":"노랑","hex":"#eab308"},{"key":"파랑","hex":"#3b82f6"},{"key":"보라","hex":"#a855f7"},
              {"key":"하양","hex":"#e5e7eb"},{"key":"날개","hex":"#f472b6"},{"key":"바위","hex":"#8b7d6b"},{"key":"얼음","hex":"#22d3ee"}],
    "locations":[{"id":1,"name":"식당","items":[{"id":"L1-0","name":"모자","colors":["빨강","파랑"]}]}],
    "specialGroups":[{"id":"sg-1","name":"행사","items":[{"id":"S-0","name":"열쇠고리","colors":["노랑"]}]}]}';

  -- 비로그인: 받기는 되고 게시는 안 된다
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  if public.get_catalog(0) is not null then raise exception 'FAIL: 게시 전인데 판이 있음'; end if;
  passed := passed + 1;
  begin
    perform public.publish_catalog(0, base);
    raise exception 'FAIL: 비로그인이 게시함';
  exception when insufficient_privilege then passed := passed + 1;
  end;
  reset role;

  -- 일반 사용자와, 비밀번호로 로그인한 운영자는 게시할 수 없다
  foreach q in array array[oauth_b, password_a] loop
    perform set_config('request.jwt.claims', q, true);
    perform set_config('request.jwt.claim.sub', q::json ->> 'sub', true);
    set local role authenticated;
    begin
      perform public.publish_catalog(0, base);
      raise exception 'FAIL: 운영자가 아닌데 게시함';
    exception when others then
      if sqlerrm not like '%not_admin%' then raise; end if;
    end;
    passed := passed + 1;
    foreach q in array array[
      'select * from private.catalog_revisions', 'select * from private.catalog_released',
      'select private.rebuild_catalog_combos()'
    ] loop
      begin
        execute q;
        raise exception 'FAIL: 막혀야 하는데 됨: %', q;
      exception when insufficient_privilege then passed := passed + 1;
      end;
    end loop;
    reset role;
  end loop;

  perform set_config('request.jwt.claims', oauth_a, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;

  -- 배포돼 있던 칸이 빠진 첫 게시는 거절
  begin
    perform public.publish_catalog(0, jsonb_set(base, '{locations,0,items,0,colors}', '["파랑"]'));
    raise exception 'FAIL: 첫 게시에서 있던 색이 빠졌는데 됨';
  exception when others then
    if sqlerrm not like '%released_removed%' then raise; end if;
  end;
  passed := passed + 1;

  if public.publish_catalog(0, base) <> 1 then raise exception 'FAIL: 첫 판 번호'; end if;
  if (public.get_catalog(0) ->> 'rev')::int <> 1 or (public.get_catalog(0) #>> '{data,rev}')::int <> 1
     then raise exception 'FAIL: 받은 판 번호'; end if;
  if public.get_catalog(1) is not null then raise exception 'FAIL: 새 판이 없는데 보냄'; end if;
  passed := passed + 3;

  begin
    perform public.publish_catalog(0, base);
    raise exception 'FAIL: 옛 판에서 고친 것이 게시됨';
  exception when others then
    if sqlerrm not like '%rev_conflict%' then raise; end if;
  end;
  passed := passed + 1;

  -- 모양이 틀린 구성
  for t in select * from (values
    ('ID 겹침', jsonb_set(base, '{specialGroups,0,items,0,id}', '"L1-0"')),
    ('ID 모양', jsonb_set(base, '{specialGroups,0,items,0,id}', '"a::b"')),
    ('태그 문자', jsonb_set(base, '{specialGroups,0,items,0,name}', '"<img>"')),
    ('빈 이름', jsonb_set(base, '{specialGroups,0,name}', '""')),
    ('없는 색', jsonb_set(base, '{specialGroups,0,items,0,colors}', '["검정"]')),
    ('색 겹침', jsonb_set(base, '{specialGroups,0,items,0,colors}', '["노랑","노랑"]')),
    ('색 없음', jsonb_set(base, '{specialGroups,0,items,0,colors}', '[]')),
    ('알 개수', jsonb_set(base, '{specialGroups,0,items,0,colorTargets}', '{"노랑":0}')),
    ('목표', jsonb_set(base, '{goal}', '6')),
    ('색 목록', jsonb_set(base, '{colors,0,hex}', '"red"')),
    ('빈 목록', jsonb_set(base, '{locations}', '[]'))
  ) x(label, data) loop
    begin
      perform public.publish_catalog(1, t.data);
      raise exception 'FAIL: 게시됨: %', t.label;
    exception when others then
      if sqlerrm not like '%bad_catalog%' then raise; end if;
    end;
    passed := passed + 1;
  end loop;

  -- 공개한 것은 뺄 수 없다
  for t in select * from (values
    ('데코 삭제', jsonb_set(base, '{specialGroups,0,items}', '[]')),
    ('색 삭제', jsonb_set(base, '{locations,0,items,0,colors}', '["빨강"]'))
  ) x(label, data) loop
    begin
      perform public.publish_catalog(1, t.data);
      raise exception 'FAIL: 게시됨: %', t.label;
    exception when others then
      if sqlerrm not like '%released_removed%' then raise; end if;
    end;
    passed := passed + 1;
  end loop;

  -- 숨김, 알 늘리기, 예약 데코 추가는 된다
  item := '{"id":"S-new","name":"새 데코","colors":["빨강"],"hidden":true,"openOn":"2999-01-01"}';
  v2 := jsonb_set(base, '{specialGroups,0,items,0,hidden}', 'true');
  v2 := jsonb_set(v2, '{locations,0,items,0,colorTargets}', '{"빨강":2}');
  next := jsonb_set(v2, '{specialGroups,0,items}', (v2 #> '{specialGroups,0,items}') || item);
  if public.publish_catalog(1, next) <> 2 then raise exception 'FAIL: 둘째 판'; end if;
  passed := passed + 1;

  reset role;
  if exists (select 1 from private.catalog_combos where item_id = 'S-new') then raise exception 'FAIL: 예약 데코가 통계에 들어감'; end if;
  if exists (select 1 from private.catalog_combos where item_id = 'S-0') then raise exception 'FAIL: 숨긴 데코가 통계에 남음'; end if;
  if (select count(*) from private.catalog_combos where item_id = 'L1-0') <> 3 then raise exception 'FAIL: 알을 늘린 칸 수'; end if;
  passed := passed + 3;
  set local role authenticated;

  -- 공개 전 데코는 뺄 수 있고, 줄인 알은 거절
  if public.publish_catalog(2, v2) <> 3 then raise exception 'FAIL: 예약 데코를 뺄 수 없음'; end if;
  passed := passed + 1;
  begin
    perform public.publish_catalog(3, jsonb_set(v2, '{locations,0,items,0,colorTargets}', '{"빨강":1}'));
    raise exception 'FAIL: 알을 줄였는데 됨';
  exception when others then
    if sqlerrm not like '%released_removed%' then raise; end if;
  end;
  passed := passed + 1;

  -- 공개일이 오늘인 데코는 곧바로 공개라, 다음 판에서 뺄 수 없다
  item := jsonb_set(item, '{openOn}', to_jsonb(to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD')));
  next := jsonb_set(v2, '{specialGroups,0,items}', (v2 #> '{specialGroups,0,items}') || item);
  if public.publish_catalog(3, next) <> 4 then raise exception 'FAIL: 넷째 판'; end if;
  begin
    perform public.publish_catalog(4, v2);
    raise exception 'FAIL: 공개한 새 데코를 뺐는데 됨';
  exception when others then
    if sqlerrm not like '%released_removed%' then raise; end if;
  end;
  passed := passed + 2;
  reset role;

  raise exception 'ALL_PASSED (%개 통과)', passed;
end $test$;
