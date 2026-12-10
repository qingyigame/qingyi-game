-- 兑换码：后台录入、前台只看到可用的码。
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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c3', 'c3@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000c3'); select public.create_my_profile('兑换码测', 1::smallint);

-- 准备：两款已上架的游戏
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"codes-pub","name":"兑换码游戏"}')::text);
insert into t.ids values ('o', public.admin_create_game('{"slug":"codes-other","name":"兑换码别的"}')::text);
select public.admin_update_game(t.v('g')::bigint, jsonb_build_object(
  'icon_media_id', public.register_upload('game/2026/12/codes-icon.webp', 'game', 'image/webp', 1000),
  'cover_media_id', public.register_upload('game/2026/12/codes-cover.webp', 'game', 'image/webp', 1000),
  'release_at', '2020-01-01T00:00:00Z'));
select public.admin_update_game(t.v('o')::bigint, jsonb_build_object(
  'icon_media_id', public.register_upload('game/2026/12/codes-icon2.webp', 'game', 'image/webp', 1000),
  'cover_media_id', public.register_upload('game/2026/12/codes-cover2.webp', 'game', 'image/webp', 1000),
  'release_at', '2020-01-01T00:00:00Z'));
select public.admin_set_game_status(t.v('g')::bigint, 'published');
select public.admin_set_game_status(t.v('o')::bigint, 'published');

-- ---------- 管理员录入 ----------
insert into t.ids values ('c1', public.admin_save_redeem_code(null, jsonb_build_object(
  'game_id', t.v('g'), 'code', '  QINGYI2026 ', 'reward', '钻石 ×100', 'is_visible', true))::text);
select t.ok((select code = 'QINGYI2026' and reward = '钻石 ×100' from public.redeem_codes where id = t.v('c1')::bigint), '码去掉首尾空格');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"QINGYI2026","is_visible":true}')$$, t.v('g')),
  '同一游戏不能重复');
select public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('o'), 'code', 'QINGYI2026', 'is_visible', true));
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"%s"}')$$, t.v('g'), repeat('a', 101)), '码超过 100 字');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"  "}')$$, t.v('g')), '码不能为空');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"R","reward":"%s"}')$$, t.v('g'), repeat('a', 501)),
  '奖励说明超过 500 字');
select public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('o'), 'code', 'LONG', 'reward', repeat('奖', 500)));
select t.fails($$select public.admin_save_redeem_code(null, '{"game_id":999999,"code":"X"}')$$, '游戏不存在');
select t.fails($$select public.admin_save_redeem_code(999999, '{"game_id":1,"code":"X"}')$$, '修改不存在的码');
insert into t.ids values ('c_old', public.admin_save_redeem_code(null, jsonb_build_object(
  'game_id', t.v('g'), 'code', 'OLD', 'is_visible', true, 'expires_at', '2020-01-01T00:00:00Z'))::text);
insert into t.ids values ('c_off', public.admin_save_redeem_code(null, jsonb_build_object(
  'game_id', t.v('g'), 'code', 'HIDDEN', 'is_visible', false))::text);
insert into t.ids values ('c_del', public.admin_save_redeem_code(null, jsonb_build_object(
  'game_id', t.v('g'), 'code', 'GONE', 'is_visible', true))::text);
select public.admin_delete_redeem_code(t.v('c_del')::bigint);
select t.fails(format($$select public.admin_delete_redeem_code(%s)$$, t.v('c_del')), '不能重复删除');
insert into t.ids values ('c_again', public.admin_save_redeem_code(null, jsonb_build_object(
  'game_id', t.v('g'), 'code', 'GONE', 'is_visible', true, 'expires_at', '2099-01-01T00:00:00Z'))::text);
-- 修改：整条覆盖
select public.admin_save_redeem_code(t.v('c1')::bigint, jsonb_build_object(
  'game_id', t.v('g'), 'code', 'QINGYI2026', 'reward', '钻石 ×200', 'is_visible', true));
select t.ok((select reward = '钻石 ×200' from public.redeem_codes where id = t.v('c1')::bigint), '修改奖励说明');
select t.ok((select count(*) >= 6 from public.admin_audit_logs where action like 'redeem_code.%'), '兑换码操作记了日志');
select t.ok((select count(*) = 5 from public.redeem_codes where game_id = t.v('g')::bigint), '管理员能看到全部（含隐藏、过期、已删除）');

-- ---------- 游客 ----------
select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select array_agg(code order by code) = array['GONE', 'QINGYI2026'] from public.redeem_codes where game_id = t.v('g')::bigint),
  '游客只看到上架、未删、未过期的码');
select t.fails(format($$insert into public.redeem_codes (game_id, code) values (%s, 'x')$$, t.v('g')), '游客不能直接写');
select t.fails($$select created_by from public.redeem_codes$$, '游客不能看录入人');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"X"}')$$, t.v('g')), '游客不能录码');

-- ---------- 玩家、未两步验证的管理员 ----------
reset role;
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000c3');
select t.ok((select count(*) = 2 from public.redeem_codes where game_id = t.v('g')::bigint), '玩家也只看到可用的码');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"X"}')$$, t.v('g')), '玩家不能录码');
select t.fails(format($$select public.admin_delete_redeem_code(%s)$$, t.v('c1')), '玩家不能删码');
select t.fails(format($$update public.redeem_codes set code = 'X' where id = %s$$, t.v('c1')), '玩家不能直接改');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"X"}')$$, t.v('g')), '管理员 aal1 录码');

-- ---------- 游戏下架后码看不到 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_game_status(t.v('g')::bigint, 'unpublished');
select t.login('00000000-0000-0000-0000-0000000000c3');
select t.ok((select count(*) = 0 from public.redeem_codes where game_id = t.v('g')::bigint), '游戏下架后码看不到');
select t.ok((select count(*) = 1 from public.redeem_codes where game_id = t.v('o')::bigint), '别的游戏的码不受影响');

reset role;
drop schema t cascade;
\echo 兑换码测试全部通过
