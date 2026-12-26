-- 1년 미접속 계정: 30일 전에 메일로 알리고, 알림이 나간 계정만 지운다.
-- 01~03 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
-- 실행하기 전이나 뒤에 Vault에 resend_api_key 이름으로 Resend API 키를 넣는다. 키가 없으면 메일을 보내지 않고, 아무것도 지우지 않는다.
-- 접속 시각(profiles.last_seen_at)은 앱을 열 때(touch_seen)와 기록을 저장할 때(save_record) 갱신된다.

create extension if not exists pg_net;

begin;

create table if not exists private.inactive_notices (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  seen_at    timestamptz not null,  -- 알릴 때의 마지막 접속 시각. 그 뒤에 접속하면 알림은 무효
  request_id bigint,                -- pg_net 요청 번호
  tried_at   timestamptz not null default now(),
  sent_at    timestamptz            -- 메일 서버가 받은 시각. 비어 있으면 삭제하지 않는다
);
alter table private.inactive_notices enable row level security;
revoke all on private.inactive_notices from anon, authenticated;

-- 보낸 요청의 결과를 적는다. pg_net은 응답을 몇 시간만 보관하므로 보낸 날 안에 불러야 한다
create or replace function private.inactive_confirm() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.inactive_notices n using public.profiles p
  where p.user_id = n.user_id and p.last_seen_at <> n.seen_at;

  update private.inactive_notices n set sent_at = r.created
  from net._http_response r
  where n.sent_at is null and r.id = n.request_id and r.status_code between 200 and 299
    and r.created >= n.tried_at - interval '1 minute';
end $$;

-- 한 번에 한 명에게 보낸다. 실패한 주소는 다음 날 다시 시도하고, 다른 사람의 발송을 막지 않는다
create or replace function private.inactive_send() returns void
language plpgsql security definer set search_path = '' as $$
declare
  key text;
  target record;
  delete_on text;
  rid bigint;
begin
  perform private.inactive_confirm();

  select s.decrypted_secret into key from vault.decrypted_secrets s where s.name = 'resend_api_key';
  if key is null then return; end if;

  select p.user_id, p.last_seen_at, u.email into target
  from public.profiles p
  join auth.users u on u.id = p.user_id
  left join private.inactive_notices n on n.user_id = p.user_id
  where p.last_seen_at < now() - interval '335 days' and u.email is not null
    and (n.user_id is null or (n.sent_at is null and n.tried_at < now() - interval '20 hours'))
  order by n.tried_at nulls first, p.last_seen_at
  limit 1;
  if not found then return; end if;

  delete_on := to_char(greatest(target.last_seen_at + interval '1 year', now() + interval '30 days')
                       at time zone 'Asia/Seoul', 'YYYY"년" FMMM"월" FMDD"일"');

  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', '데코 도감 <no-reply@mybloomdeco.app>',
      'to', jsonb_build_array(target.email),
      'reply_to', 'support@mybloomdeco.app',
      'subject', '[데코 도감] 오래 접속하지 않은 계정을 삭제할 예정이에요',
      'text', concat_ws(E'\n',
        '안녕하세요, 데코 도감입니다.',
        '',
        '1년 가까이 접속하지 않아 ' || delete_on || ' 이후에 계정과 서버에 저장된 기록을 삭제할 예정입니다.',
        '',
        '계속 사용하시려면 그 전에 로그인한 상태로 https://mybloomdeco.app 을 한 번 열어 주세요.',
        '삭제해도 괜찮다면 아무것도 하지 않으셔도 됩니다. 기기에 저장된 기록은 지워지지 않습니다.',
        '',
        '문의: support@mybloomdeco.app'))
  ) into rid;

  insert into private.inactive_notices (user_id, seen_at, request_id)
  values (target.user_id, target.last_seen_at, rid)
  on conflict (user_id) do update
  set seen_at = excluded.seen_at, request_id = excluded.request_id, tried_at = now(), sent_at = null;
end $$;

-- 1년이 지났고, 알림이 나간 지 30일이 지났고, 그 뒤에 접속하지 않은 계정
create or replace function private.inactive_delete() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.inactive_confirm();
  delete from auth.users u
  using private.inactive_notices n, public.profiles p
  where n.user_id = u.id and p.user_id = u.id
    and p.last_seen_at = n.seen_at
    and p.last_seen_at < now() - interval '1 year'
    and n.sent_at < now() - interval '30 days';
end $$;

revoke execute on function private.inactive_confirm(), private.inactive_send(), private.inactive_delete()
  from public, anon, authenticated;

commit;

-- 시각은 UTC. 00:00~00:58(한국 09시대)에 2분마다 한 통씩, 하루 최대 30통
select cron.schedule('decodex-inactive-send', '*/2 0 * * *', 'select private.inactive_send()');
select cron.schedule('decodex-inactive-confirm', '30 1 * * *', 'select private.inactive_confirm()');
select cron.schedule('decodex-inactive-delete', '50 19 * * *', 'select private.inactive_delete()');
