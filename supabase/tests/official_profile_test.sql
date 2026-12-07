-- 官方账号主页：资料、关注、帖子列表。
\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema t;
grant usage on schema t to anon, authenticated;
create function t.ok(p_cond boolean, p_hint text) returns void language plpgsql as $$
begin if p_cond is not true then raise exception '检查不通过：%', p_hint; end if; end $$;
create function t.login(p_uid uuid, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'aal', p_aal, 'role', 'authenticated')::text, false);
$$;
create table t.ids (k text primary key, v text);
grant all on t.ids to anon, authenticated;
create function t.v(p_k text) returns text language sql as $$ select v from t.ids where k = p_k $$;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'c1@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000c1'); select public.create_my_profile('官主页测', 1::smallint);

select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"official-game","name":"官号游戏"}')::text);
insert into t.ids values ('d', public.admin_create_game('{"slug":"official-draft","name":"草稿官号"}')::text);
select public.admin_update_game(t.v('g')::bigint, jsonb_build_object(
  'icon_media_id', public.register_upload('game/2026/12/o-icon.webp', 'game', 'image/webp', 1000),
  'cover_media_id', public.register_upload('game/2026/12/o-cover.webp', 'game', 'image/webp', 1000),
  'release_at', '2020-01-01T00:00:00Z'));
select public.admin_set_game_status(t.v('g')::bigint, 'published');
insert into t.ids values ('p', public.admin_create_official_post(t.v('g')::bigint, 'announcement', '开服公告', '明天开服')::text);
reset role;
insert into t.ids select 'o', id::text from public.official_accounts where game_id = t.v('g')::bigint;
insert into t.ids select 'od', id::text from public.official_accounts where game_id = t.v('d')::bigint;
set role authenticated;

select t.login('00000000-0000-0000-0000-0000000000c1');
select t.ok((select name = '官号游戏运营组' and post_count = 1 and not i_follow from public.get_official_account(t.v('o')::bigint)), '官方账号资料');
select t.ok((select count(*) = 0 from public.get_official_account(t.v('od')::bigint)), '草稿游戏的官方账号不显示');
select t.ok((select author ->> 'id' = t.v('o') from public.get_post(t.v('p')::bigint)), '帖子作者带官方账号 id');
select public.follow(null, t.v('o')::bigint);
select t.ok((select i_follow and follower_count = 1 from public.get_official_account(t.v('o')::bigint)), '关注官方账号');
select public.unfollow(null, t.v('o')::bigint);
select t.ok((select not i_follow and follower_count = 0 from public.get_official_account(t.v('o')::bigint)), '取消关注');
select t.ok((select count(*) = 1 from public.list_official_posts(t.v('o')::bigint)), '官方帖子列表');

select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select count(*) = 1 from public.get_official_account(t.v('o')::bigint)), '未登录能看官方主页');

reset role;
drop schema t cascade;
\echo 官方账号主页测试全部通过
