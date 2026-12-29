-- 접근 차단 시험. 01~09를 넣은 dev에서만 실행한다.
-- 끝은 항상 "오류"로 끝난다. 그래야 시험용 사용자와 기록이 모두 되돌려진다.
--   성공: ERROR: ALL_PASSED (n개 통과)
--   실패: ERROR: FAIL: 어떤 항목

do $test$
declare
  a uuid := '00000000-0000-4000-8000-00000000000a';
  b uuid := '00000000-0000-4000-8000-00000000000b';
  passed int := 0;
  hid bigint;
  others int;
  n int;
  r bigint;
  q text;
  -- 실패해야 하는 문장들
  denied text[];
begin
  insert into auth.users (id, email) values (a, 'rls-a@example.invalid'), (b, 'rls-b@example.invalid');

  -- A: 가입하기 전에는 저장할 수 없다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  begin
    perform public.save_record(1, '{}', '{}', 0, 1);
    raise exception 'FAIL: 가입 전 저장이 됨';
  exception when others then
    if sqlerrm not like '%signup_required%' then raise; end if;
  end;
  passed := passed + 1;

  -- 14세 확인 없이는 가입할 수 없다
  begin
    perform public.complete_signup(false, 'test', true);
    raise exception 'FAIL: 나이 확인 없이 가입됨';
  exception when others then
    if sqlerrm not like '%age_required%' then raise; end if;
  end;
  passed := passed + 1;

  perform public.complete_signup(true, 'test', true);
  r := public.save_record(1, '{"L1-1::red": 2}', '{}', 0, 1);
  if r <> 1 then raise exception 'FAIL: 첫 저장 rev %', r; end if;
  r := public.save_record(1, '{"L1-1::red": 3}', '{}', 1, 1);
  if r <> 2 then raise exception 'FAIL: 두 번째 저장 rev %', r; end if;
  -- 남긴 것이 없으면 바꾸기 전 기록을 바로 남기고, 곧이어 바꾼 것은 남기지 않는다(09_history.sql)
  select count(*) into n from public.record_history;
  if n <> 1 then raise exception 'FAIL: 첫 이전 기록 %', n; end if;
  r := public.save_record(1, '{"L1-1::red": 4}', '{}', 2, 1);
  select count(*) into n from public.record_history;
  if n <> 1 then raise exception 'FAIL: 방금 것까지 남음'; end if;
  passed := passed + 1;

  -- 5분 넘게 쉬었다가 바꾸면 남는다
  reset role;
  update public.records set updated_at = now() - interval '6 minutes' where user_id = a;
  set local role authenticated;
  r := public.save_record(1, '{"L1-1::red": 5}', '{}', r, 1);
  select count(*) into n from public.record_history where state = '{"L1-1::red": 4}' and written_at < now() - interval '5 minutes';
  if n <> 1 then raise exception 'FAIL: 쉰 뒤의 이전 기록이 안 남음'; end if;
  passed := passed + 1;

  -- 쉬지 않아도 마지막으로 남긴 지 15분이 지나면 남는다
  reset role;
  update public.record_history set saved_at = now() - interval '16 minutes' where user_id = a;
  set local role authenticated;
  r := public.save_record(1, '{"L1-1::red": 6}', '{}', r, 1);
  select count(*) into n from public.record_history where state = '{"L1-1::red": 5}';
  if n <> 1 then raise exception 'FAIL: 15분 간격 기록이 안 남음'; end if;
  passed := passed + 1;

  -- 이전 기록으로 복원하면 복원하기 전 기록도 남는다
  r := public.restore_record((select id from public.record_history where state = '{"L1-1::red": 5}'), r);
  select count(*) into n from public.records where state = '{"L1-1::red": 5}';
  if n <> 1 then raise exception 'FAIL: 복원한 내용이 다름'; end if;
  select count(*) into n from public.record_history where state = '{"L1-1::red": 6}';
  if n <> 1 then raise exception 'FAIL: 복원 전 기록이 안 남음'; end if;
  passed := passed + 1;

  -- 복원을 왔다 갔다 해도 같은 값은 하나만 남는다
  r := public.restore_record((select id from public.record_history where state = '{"L1-1::red": 6}'), r);
  select count(*) into n from public.record_history;
  if n <> 4 then raise exception 'FAIL: 같은 값이 겹쳐 남음 %', n; end if;
  passed := passed + 1;

  -- 직접 저장은 3개까지, 같은 값은 한 번만
  if public.pin_record(1, r, false) <> 'saved' then raise exception 'FAIL: 직접 저장'; end if;
  if public.pin_record(1, r, false) <> 'same' then raise exception 'FAIL: 같은 값 직접 저장'; end if;
  r := public.save_record(1, '{"L1-1::red": 7}', '{}', r, 1);
  perform public.pin_record(1, r, false);
  r := public.save_record(1, '{"L1-1::red": 8}', '{}', r, 1);
  perform public.pin_record(1, r, false);
  r := public.save_record(1, '{"L1-1::red": 9}', '{}', r, 1);
  if public.pin_record(1, r, false) <> 'full' then raise exception 'FAIL: 4번째가 그냥 저장됨'; end if;
  if public.pin_record(1, r, true) <> 'saved' then raise exception 'FAIL: 바꿔 저장'; end if;
  select count(*) into n from public.record_history where kind = 'pin';
  if n <> 3 then raise exception 'FAIL: 직접 저장 수 %', n; end if;
  passed := passed + 1;

  -- 직접 저장은 지울 수 있고, 자동 기록은 지울 수 없다
  perform public.unpin_record((select max(id) from public.record_history where kind = 'pin'));
  select count(*) into n from public.record_history where kind = 'pin';
  if n <> 2 then raise exception 'FAIL: 직접 저장이 안 지워짐 %', n; end if;
  begin
    perform public.unpin_record((select max(id) from public.record_history where kind = 'auto'));
    raise exception 'FAIL: 자동 기록이 지워짐';
  exception when others then
    if sqlerrm not like '%history_not_found%' then raise; end if;
  end;
  perform public.pin_record(1, r, false);
  passed := passed + 1;

  -- 보관: 최근 5개 + 지난 5일의 날마다 하나. 직접 저장은 그대로
  reset role;
  delete from public.record_history where user_id = a and kind = 'auto';
  insert into public.record_history (user_id, slot, state, wait, rev, written_at)
  select a, 1, jsonb_build_object('L1-1::red', 100 + d), '{}', 1, now() - make_interval(days => d)
  from generate_series(7, 1, -1) d;
  insert into public.record_history (user_id, slot, state, wait, rev, written_at)
  select a, 1, jsonb_build_object('L1-1::red', 200 + i), '{}', 1, now() from generate_series(1, 5) i;
  update public.records set updated_at = now() - interval '6 minutes' where user_id = a;
  set local role authenticated;
  r := public.save_record(1, '{"L1-1::red": 10}', '{}', r, 1);
  select count(*) into n from public.record_history where kind = 'auto';
  if n <> 10 then raise exception 'FAIL: 자동 기록 보관 수 %', n; end if;
  select count(*) into n from public.record_history where state in ('{"L1-1::red": 106}', '{"L1-1::red": 107}');
  if n <> 0 then raise exception 'FAIL: 6일 넘은 기록이 남음'; end if;
  select count(*) into n from public.record_history where kind = 'pin';
  if n <> 3 then raise exception 'FAIL: 직접 저장이 밀려남'; end if;
  passed := passed + 1;

  -- 옛 rev로는 덮어쓸 수 없다
  begin
    perform public.save_record(1, '{}', '{}', 1, 1);
    raise exception 'FAIL: 옛 rev로 덮어씀';
  exception when others then
    if sqlerrm not like '%rev_conflict%' then raise; end if;
  end;
  passed := passed + 1;

  -- B: A의 것은 아무것도 보이지 않는다
  select max(id) into hid from public.record_history;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;
  perform public.complete_signup(true, 'test', false);
  select (select count(*) from public.profiles where user_id = a)
       + (select count(*) from public.consents where user_id = a)
       + (select count(*) from public.game_accounts where user_id = a)
       + (select count(*) from public.records)
       + (select count(*) from public.record_history) into n;
  if n <> 0 then raise exception 'FAIL: 남의 행이 보임 %', n; end if;
  passed := passed + 1;

  -- B는 A의 이전 기록으로 복원할 수 없다
  begin
    perform public.restore_record(hid, 1);
    raise exception 'FAIL: 남의 이전 기록으로 복원됨';
  exception when others then
    if sqlerrm not like '%history_not_found%' then raise; end if;
  end;
  passed := passed + 1;

  -- B는 A가 직접 저장한 것을 지울 수 없다
  reset role;
  select max(id) into hid from public.record_history where user_id = a and kind = 'pin';
  set local role authenticated;
  begin
    perform public.unpin_record(hid);
    raise exception 'FAIL: 남의 직접 저장이 지워짐';
  exception when others then
    if sqlerrm not like '%history_not_found%' then raise; end if;
  end;
  passed := passed + 1;

  -- B가 A의 행을 지우거나 고쳐도 아무 일도 없다
  delete from public.game_accounts where user_id = a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: 남의 계정을 지움'; end if;
  update public.game_accounts set name = 'x' where user_id = a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: 남의 계정을 고침'; end if;
  passed := passed + 1;

  denied := array[
    format('insert into public.game_accounts (user_id, slot) values (%L, 2)', a),
    format('insert into public.records (user_id, slot) values (%L, 1)', b),
    'update public.records set rev = 99',
    'update public.profiles set last_seen_at = now()',
    format('insert into public.consents (user_id, kind, version, agreed) values (%L, ''stats'', ''x'', true)', b),
    format('insert into public.ai_usage (user_id, day) values (%L, current_date)', b),
    'select * from private.stats_daily',
    'select * from private.catalog_combos',
    'select private.aggregate_daily()',
    format('select private.keep_history(%L, 1)', a)
  ];
  foreach q in array denied loop
    begin
      execute q;
      raise exception 'FAIL: 막혀야 하는데 됨: %', q;
    exception when insufficient_privilege then passed := passed + 1;
    end;
  end loop;

  -- 로그인하지 않은 사람
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  foreach q in array array[
    'select * from public.records', 'select * from public.profiles',
    'select public.save_record(1, ''{}'', ''{}'', 0, 1)', 'select public.delete_my_account()',
    'select public.restore_record(1, 1)', 'select public.pin_record(1, 1, false)', 'select public.unpin_record(1)'
  ] loop
    begin
      execute q;
      raise exception 'FAIL: 비로그인이 됨: %', q;
    exception when insufficient_privilege then passed := passed + 1;
    end;
  end loop;

  -- 집계: 동의한 사람만 대상. dev에 이미 있는 동의자 수에 A만 더해져야 한다
  reset role;
  select count(*) into others from public.records x
  where x.slot = 1 and x.state <> '{}'::jsonb and x.user_id not in (a, b)
    and (select c.agreed from public.consents c
         where c.user_id = x.user_id and c.kind = 'stats' order by c.id desc limit 1);
  perform private.aggregate_daily();
  select count(*) into n from private.stats_daily
  where metric = 'own_rate' and item_id = 'L1-1' and color = 'red' and sample_size = others + 1
    and value > 0 and (others > 0 or value = 1);
  if n <> 1 then raise exception 'FAIL: 보유율 집계'; end if;
  passed := passed + 1;

  -- 탈퇴하면 모든 행이 함께 지워진다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  perform public.delete_my_account();
  reset role;
  select (select count(*) from public.profiles where user_id = a)
       + (select count(*) from public.consents where user_id = a)
       + (select count(*) from public.game_accounts where user_id = a)
       + (select count(*) from public.records where user_id = a)
       + (select count(*) from public.record_history where user_id = a) into n;
  if n <> 0 then raise exception 'FAIL: 탈퇴 뒤 남은 행 %', n; end if;
  passed := passed + 1;

  raise exception 'ALL_PASSED (%개 통과)', passed;
end
$test$;
