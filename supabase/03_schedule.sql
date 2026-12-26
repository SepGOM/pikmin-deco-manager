-- 하루 한 번 도는 작업. 01, 02 다음에 실행한다.
-- 시각은 UTC: 19:10 UTC = 한국 04:10
-- 1년 미접속 계정의 알림과 삭제는 04_inactive.sql에 있다.

create extension if not exists pg_cron;

select cron.schedule('decodex-aggregate', '10 19 * * *', 'select private.aggregate_daily()');
select cron.schedule('decodex-cleanup-unfinished', '30 19 * * *', 'select private.cleanup_unfinished()');
