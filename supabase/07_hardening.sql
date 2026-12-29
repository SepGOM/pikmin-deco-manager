-- 저장 공간 도배 막기. 01~06 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
--
-- 가입한 계정 하나가 앱을 거치지 않고 함수를 직접 불러 DB를 채우지 못하게 한다.
-- 무료 프로젝트의 DB는 500MB이고, 넘으면 읽기 전용이 되어 모두의 저장이 멈춘다.

begin;

-- 기록 한 칸의 크기. 모든 데코를 모은 기록이 약 60KB다.
-- not valid: 이미 저장된 행은 검사하지 않고 앞으로의 저장에만 적용한다
alter table public.records drop constraint if exists records_state_check;
alter table public.records add constraint records_state_check
  check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 100000) not valid;
alter table public.records drop constraint if exists records_wait_check;
alter table public.records add constraint records_wait_check
  check (jsonb_typeof(wait) = 'object' and pg_column_size(wait) < 30000) not valid;

-- 가입을 마친 사람이 다시 불러도 동의 기록을 더 쌓지 않는다
create or replace function public.complete_signup(p_age_ok boolean, p_version text, p_stats boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_age_ok is not true then raise exception 'age_required'; end if;
  perform pg_advisory_xact_lock(hashtext('decodex-consent' || uid::text));
  if private.signup_complete(uid) then return; end if;
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;
  insert into public.consents (user_id, kind, version, agreed)
  values (uid, 'terms', p_version, true), (uid, 'privacy', p_version, true),
         (uid, 'overseas', p_version, true), (uid, 'stats', p_version, coalesce(p_stats, false));
end $$;

-- 바뀔 때만 남기고, 하루 20번까지 바꿀 수 있다. 철회는 언제나 받는다
create or replace function public.set_stats_consent(p_agreed boolean, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  latest boolean;
begin
  if uid is null or not private.signup_complete(uid) then raise exception 'signup_required'; end if;
  perform pg_advisory_xact_lock(hashtext('decodex-consent' || uid::text));
  select c.agreed into latest from public.consents c
  where c.user_id = uid and c.kind = 'stats' order by c.id desc limit 1;
  if latest is not distinct from p_agreed then return; end if;
  if p_agreed and (select count(*) from public.consents c
                   where c.user_id = uid and c.kind = 'stats' and c.at > now() - interval '1 day') >= 20 then
    raise exception 'too_many_changes';
  end if;
  insert into public.consents (user_id, kind, version, agreed) values (uid, 'stats', p_version, p_agreed);
end $$;

commit;
