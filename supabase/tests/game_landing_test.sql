-- 游戏专属页：PC 下载链接、按钮点击记录与统计。
\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema t;
grant usage on schema t to anon, authenticated;
create function t.fails(p_sql text, p_hint text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then return; end;
  raise exception '本应失败却成功了：%', p_hint;
end $$;
create function t.ok(p_cond boolean, p_hint text) returns void language plpgsql as $$
begin if p_cond is not true then raise exception '检查不通过：%', p_hint; end if; end $$;
create function t.login(p_uid uuid, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'aal', p_aal, 'role', 'authenticated')::text, false);
$$;
create table t.ids (k text primary key, v text);
grant all on t.ids to anon, authenticated;
create function t.v(p_k text) returns text language sql as $$ select v from t.ids where k = p_k $$;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c2', 'c2@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000c2'); select public.create_my_profile('专属页测', 1::smallint);

-- 准备：一款已上架、一款草稿
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"landing-pub","name":"专属页游戏","pc_url":"https://example.com/pc0"}')::text);
insert into t.ids values ('d', public.admin_create_game('{"slug":"landing-draft","name":"专属页草稿"}')::text);
select public.admin_update_game(t.v('g')::bigint, jsonb_build_object(
  'icon_media_id', public.register_upload('game/2026/12/landing-icon.webp', 'game', 'image/webp', 1000),
  'cover_media_id', public.register_upload('game/2026/12/landing-cover.webp', 'game', 'image/webp', 1000),
  'release_at', '2020-01-01T00:00:00Z'));
select public.admin_set_game_status(t.v('g')::bigint, 'published');

-- ---------- PC 下载链接 ----------
select t.ok((select pc_url = 'https://example.com/pc0' from public.games where id = t.v('g')::bigint), '新建游戏时能填 PC 链接');
select t.fails(format($$select public.admin_update_game(%s, '{"pc_url":"ftp://x"}')$$, t.v('g')), 'PC 链接必须 http(s)');
select public.admin_update_game(t.v('g')::bigint, '{"pc_url":"https://example.com/pc"}');
select public.admin_update_game(t.v('g')::bigint, '{"name":"专属页游戏"}');
select t.ok((select pc_url = 'https://example.com/pc' from public.games where id = t.v('g')::bigint), '不传 pc_url 时保持原值');

select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select pc_url = 'https://example.com/pc' from public.games where slug = 'landing-pub'), '游客能读 PC 链接');

-- ---------- 记录点击（游客） ----------
select public.record_game_click(t.v('g')::bigint, 'android', 'mobile');
select public.record_game_click(t.v('g')::bigint, 'pc', 'desktop');
select t.fails(format($$select public.record_game_click(%s, 'android', 'mobile')$$, t.v('d')), '草稿游戏不能记点击');
select t.fails(format($$select public.record_game_click(%s, 'qq', 'mobile')$$, t.v('g')), '按钮名不对');
select t.fails(format($$select public.record_game_click(%s, 'android', 'tablet')$$, t.v('g')), '设备名不对');
select t.fails($$select public.record_game_click(999999, 'android', 'mobile')$$, '游戏不存在');
select t.fails($$select * from public.game_link_clicks$$, '游客不能直接读点击表');
select t.fails(format($$insert into public.game_link_clicks (game_id, button, device) values (%s, 'android', 'mobile')$$, t.v('g')),
  '游客不能直接写点击表');
select t.fails(format($$select * from public.admin_game_click_stats(%s)$$, t.v('g')), '游客看统计');

-- ---------- 玩家 ----------
reset role;
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000c2');
select public.record_game_click(t.v('g')::bigint, 'register', 'desktop');
select t.fails($$select * from public.game_link_clicks$$, '玩家不能直接读点击表');
select t.fails(format($$select * from public.admin_game_click_stats(%s)$$, t.v('g')), '玩家看统计');

-- ---------- 下架后不能再记 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_game_status(t.v('g')::bigint, 'unpublished');
select t.login('00000000-0000-0000-0000-0000000000c2');
select t.fails(format($$select public.record_game_click(%s, 'android', 'mobile')$$, t.v('g')), '下架游戏不能记点击');

-- ---------- 统计 ----------
reset role;
insert into public.game_link_clicks (game_id, button, device, created_at)
  values (t.v('g')::bigint, 'android', 'mobile', now() - interval '8 days');
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails(format($$select * from public.admin_game_click_stats(%s)$$, t.v('g')), '管理员 aal1 看统计');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select t.ok((select total = 2 and last_7d = 1 from public.admin_game_click_stats(t.v('g')::bigint) where button = 'android'),
  '安卓：总数含 8 天前的，最近 7 天不含');
select t.ok((select total = 1 and last_7d = 1 from public.admin_game_click_stats(t.v('g')::bigint) where button = 'pc'), 'PC 统计');
select t.ok((select count(*) = 3 from public.admin_game_click_stats(t.v('g')::bigint)), '没点过的按钮不出现');
select t.ok((select count(*) = 0 from public.admin_game_click_stats(t.v('d')::bigint)), '别的游戏没有记录');

reset role;
drop schema t cascade;
\echo 游戏专属页测试全部通过
