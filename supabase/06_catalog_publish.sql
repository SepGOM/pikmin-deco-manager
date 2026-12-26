-- 데코 구성 게시 (설계_데코관리.md)
-- 01, 05 다음에 SQL Editor에서 실행한다(다시 실행해도 된다).
--
-- 게시가 시작되면 통계 기준 목록(private.catalog_combos)은 여기서 갱신한다. 02_catalog.sql은 다시 실행하지 않는다.

begin;

-- 게시한 판. 지우지 않고 쌓는다
create table if not exists private.catalog_revisions (
  rev          int primary key check (rev > 0),
  data         jsonb not null,
  published_at timestamptz not null default now(),
  published_by uuid
);
alter table private.catalog_revisions enable row level security;
revoke all on private.catalog_revisions from public, anon, authenticated;

-- 한 번이라도 공개된 적 있는 칸. 사용자 기록이 묶여 있으므로 이후의 판에서 빠지면 안 된다
create table if not exists private.catalog_released (
  item_id text not null,
  color   text not null,
  slot    int  not null,
  name    text not null,
  primary key (item_id, color, slot)
);
alter table private.catalog_released enable row level security;
revoke all on private.catalog_released from public, anon, authenticated;

-- 앱의 isReleased와 같은 규칙: 숨김이 아니거나 공개일이 지났으면 공개
create or replace function private.catalog_is_released(x jsonb, today text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(x -> 'hidden' is distinct from 'true'::jsonb, true)
      or coalesce(x ->> 'openOn' <= today, false);
$$;

-- 구성을 (데코, 색, 알 번호) 한 줄씩으로 편다
create or replace function private.catalog_rows(p_data jsonb)
returns table (item_id text, color text, slot int, name text, group_name text, section text,
               is_rare boolean, released boolean)
language sql stable set search_path = '' as $$
  select i.item ->> 'id',
         case c.color when '빨강' then 'red' when '노랑' then 'yellow' when '파랑' then 'blue'
           when '보라' then 'purple' when '하양' then 'white' when '날개' then 'wing'
           when '바위' then 'rock' when '얼음' then 'ice' end,
         n.slot,
         i.item ->> 'name',
         g.grp ->> 'name',
         s.section,
         coalesce((i.item ->> 'isRare')::boolean, false),
         private.catalog_is_released(g.grp, t.today) and private.catalog_is_released(i.item, t.today)
  from (values ('locations'), ('specialGroups')) s(section)
  cross join lateral (select to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD') as today) t
  cross join lateral jsonb_array_elements(p_data -> s.section) g(grp)
  cross join lateral jsonb_array_elements(g.grp -> 'items') i(item)
  cross join lateral jsonb_array_elements_text(i.item -> 'colors') c(color)
  cross join lateral generate_series(0, coalesce((i.item -> 'colorTargets' ->> c.color)::int, 1) - 1) n(slot);
$$;

-- 모양 검사. 문제가 있으면 'bad_catalog: 이유'로 실패한다
create or replace function private.check_catalog(p_data jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare
  colors constant text[] := array['빨강','노랑','파랑','보라','하양','날개','바위','얼음'];
  id_form constant text := '^[A-Za-z0-9_-]{1,64}$';
  section text;
  grp jsonb;
  item jsonb;
  c jsonb;
  group_ids text[] := '{}';
  item_ids text[] := '{}';
  item_colors text[];
begin
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'bad_catalog: 구성이 아니에요'; end if;
  if octet_length(p_data::text) > 200000 then raise exception 'bad_catalog: 구성이 너무 커요'; end if;
  -- 이름과 문구는 화면에 그대로 쓰이므로 태그 문자는 받지 않는다
  if strpos(p_data::text, '<') > 0 then raise exception 'bad_catalog: < 문자는 쓸 수 없어요'; end if;
  if p_data -> 'goal' is distinct from '5'::jsonb then raise exception 'bad_catalog: 목표 마릿수가 달라요'; end if;
  if jsonb_typeof(p_data -> 'version') is distinct from 'number' then raise exception 'bad_catalog: version이 없어요'; end if;
  if jsonb_typeof(p_data -> 'colors') is distinct from 'array'
     or (select array_agg(x ->> 'key' order by n) from jsonb_array_elements(p_data -> 'colors') with ordinality e(x, n))
        is distinct from colors
     or exists (select 1 from jsonb_array_elements(p_data -> 'colors') e(x)
                where coalesce(x ->> 'hex', '') !~ '^#[0-9a-fA-F]{6}$')
  then raise exception 'bad_catalog: 색 목록이 달라요'; end if;

  foreach section in array array['locations', 'specialGroups'] loop
    if jsonb_typeof(p_data -> section) is distinct from 'array' or jsonb_array_length(p_data -> section) = 0 then
      raise exception 'bad_catalog: % 목록이 비었어요', section;
    end if;
    for grp in select * from jsonb_array_elements(p_data -> section) loop
      if coalesce(grp ->> 'id', '') !~ id_form then raise exception 'bad_catalog: 분류 ID가 잘못됐어요'; end if;
      if grp ->> 'id' = any(group_ids) then raise exception 'bad_catalog: 분류 ID가 겹쳐요 (%)', grp ->> 'id'; end if;
      group_ids := group_ids || (grp ->> 'id');
      if length(coalesce(grp ->> 'name', '')) not between 1 and 60 then raise exception 'bad_catalog: 분류 이름이 비었거나 너무 길어요'; end if;
      if jsonb_typeof(grp -> 'items') is distinct from 'array' then raise exception 'bad_catalog: 데코 목록이 없어요'; end if;

      for item in select * from jsonb_array_elements(grp -> 'items') loop
        if coalesce(item ->> 'id', '') !~ id_form then raise exception 'bad_catalog: 데코 ID가 잘못됐어요'; end if;
        if item ->> 'id' = any(item_ids) then raise exception 'bad_catalog: 데코 ID가 겹쳐요 (%)', item ->> 'id'; end if;
        item_ids := item_ids || (item ->> 'id');
        if length(coalesce(item ->> 'name', '')) not between 1 and 60 then raise exception 'bad_catalog: 데코 이름이 비었거나 너무 길어요'; end if;
        if jsonb_typeof(item -> 'colors') is distinct from 'array' or jsonb_array_length(item -> 'colors') = 0 then
          raise exception 'bad_catalog: 색이 없는 데코가 있어요 (%)', item ->> 'name';
        end if;
        item_colors := '{}';
        for c in select * from jsonb_array_elements(item -> 'colors') loop
          if not (c #>> '{}') = any(colors) or (c #>> '{}') = any(item_colors) then
            raise exception 'bad_catalog: 색이 잘못됐어요 (%)', item ->> 'name';
          end if;
          item_colors := item_colors || (c #>> '{}');
          if item -> 'colorTargets' -> (c #>> '{}') is not null
             and coalesce(item -> 'colorTargets' ->> (c #>> '{}'), '') !~ '^([1-9]|1[0-9]|20)$' then
            raise exception 'bad_catalog: 색별 알 개수가 잘못됐어요 (%)', item ->> 'name';
          end if;
        end loop;
      end loop;
    end loop;
  end loop;
end $$;

-- 통계 기준 목록을 최신 게시본으로 다시 만든다. 게시할 때와 매일 집계 전에 돌아,
-- 예약해 둔 데코가 공개일부터 통계에 들어가고 지울 수 없게 된다
create or replace function private.rebuild_catalog_combos() returns void
language plpgsql security definer set search_path = '' as $$
declare latest private.catalog_revisions%rowtype;
begin
  select * into latest from private.catalog_revisions order by rev desc limit 1;
  if not found then return; end if;  -- 게시 전에는 02_catalog.sql의 목록을 그대로 둔다

  -- 앱(REST)에서 부른 함수 안에서도 WHERE 없는 DELETE는 막힌다(Supabase safeupdate). SQL Editor 시험에서는 안 걸린다
  delete from private.catalog_combos where true;
  insert into private.catalog_combos (item_id, color, slot, name, group_name, section, is_rare, catalog_version)
  select r.item_id, r.color, r.slot, r.name, r.group_name, r.section, r.is_rare, latest.rev
  from private.catalog_rows(latest.data) r where r.released;

  insert into private.catalog_released (item_id, color, slot, name)
  select r.item_id, r.color, r.slot, r.name from private.catalog_rows(latest.data) r where r.released
  on conflict (item_id, color, slot) do nothing;
end $$;

-- 앱이 열릴 때 부른다(비로그인 포함). 가진 판보다 새 판이 없으면 null
create or replace function public.get_catalog(p_have int default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('rev', r.rev, 'data', r.data)
  from private.catalog_revisions r
  where r.rev > coalesce(p_have, 0)
  order by r.rev desc limit 1;
$$;
revoke execute on function public.get_catalog(int) from public;
grant execute on function public.get_catalog(int) to anon, authenticated;

-- 게시. p_base는 고치기 시작한 판(첫 게시는 0). 그 사이에 다른 게시가 있었으면 거절한다
create or replace function public.publish_catalog(p_base int, p_data jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  latest int;
  missing text;
  new_rev int;
begin
  if not private.is_admin() then raise exception 'not_admin'; end if;
  perform pg_advisory_xact_lock(hashtext('decodex-publish-catalog'));

  select coalesce(max(rev), 0) into latest from private.catalog_revisions;
  if p_base is distinct from latest then raise exception 'rev_conflict'; end if;
  perform private.check_catalog(p_data);

  -- 지난 판에서 어제 이후 공개일이 된 것까지 기록한 뒤 검사한다
  perform private.rebuild_catalog_combos();
  -- 첫 게시는 지금까지 배포해 온 통계 기준 목록이 공개된 칸이다
  if latest = 0 then
    insert into private.catalog_released (item_id, color, slot, name)
    select item_id, color, slot, name from private.catalog_combos
    on conflict (item_id, color, slot) do nothing;
  end if;

  select string_agg(distinct x.name, ', ') into missing
  from private.catalog_released x
  where not exists (select 1 from private.catalog_rows(p_data) r
                    where r.item_id = x.item_id and r.color = x.color and r.slot = x.slot);
  if missing is not null then raise exception 'released_removed: %', left(missing, 200); end if;

  new_rev := latest + 1;
  insert into private.catalog_revisions (rev, data, published_by)
  values (new_rev, p_data || jsonb_build_object('rev', new_rev), auth.uid());
  perform private.rebuild_catalog_combos();
  return new_rev;
end $$;
revoke execute on function public.publish_catalog(int, jsonb) from public, anon;
grant execute on function public.publish_catalog(int, jsonb) to authenticated;

revoke execute on function
  private.catalog_is_released(jsonb, text), private.catalog_rows(jsonb),
  private.check_catalog(jsonb), private.rebuild_catalog_combos()
  from public, anon, authenticated;

-- 19:05 UTC = 한국 04:05 (집계 04:10 전). pg_cron이 없는 모의 DB에서는 건너뛴다
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('decodex-catalog-combos', '5 19 * * *', 'select private.rebuild_catalog_combos()');
  end if;
end $$;

commit;
