-- 第 2 批权限测试（游戏、标签、官方账号、推荐、评价、活动）。在第 1 批测试之后运行。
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
grant execute on all functions in schema t to anon, authenticated;

-- 准备：玩家 C、D（管理员 M = …0f 来自第 1 批）
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000c', 'c@test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000c');
select public.create_my_profile('玩家小C', 2::smallint);
select t.login('00000000-0000-0000-0000-00000000000d');
select public.create_my_profile('玩家小D', 4::smallint);

-- ---------- 玩家不能动后台 ----------
select t.fails($$select public.admin_create_game('{"slug":"x","name":"x"}')$$, '玩家建游戏');
select t.fails($$select public.admin_save_tag(null, 1, '动作')$$, '玩家建标签');
select t.fails($$insert into public.games (slug, name) values ('x', 'x')$$, '玩家直接写游戏表');
select t.fails($$select public.register_upload('game/2026/12/a.webp', 'game', 'image/webp', 1000)$$, '玩家上传游戏图');

-- ---------- 管理员：未两步验证不行 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails($$select public.admin_create_game('{"slug":"x","name":"x"}')$$, '管理员 aal1 建游戏');

-- ---------- 管理员 aal2 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values
  ('icon',  public.register_upload('game/2026/12/icon.webp',  'game', 'image/webp', 1000)::text),
  ('cover', public.register_upload('game/2026/12/cover.webp', 'game', 'image/webp', 1000)::text),
  ('shot',  public.register_upload('game/2026/12/shot.webp',  'game', 'image/webp', 1000)::text);
select t.fails($$select public.admin_create_game('{"slug":"Bad Slug","name":"x"}')$$, '网址英文名格式不对');
insert into t.ids values ('g1', public.admin_create_game('{"slug":"qingyun-jian","name":"青云剑","summary":"仙侠","android_url":"https://example.com/a"}')::text);
select t.fails($$select public.admin_create_game('{"slug":"qingyun-jian","name":"重复"}')$$, '网址英文名重复');
select t.ok((select name = '青云剑运营组' from public.official_accounts where game_id = (select v::bigint from t.ids where k = 'g1')),
  '建游戏时自动建官方账号');
select t.fails(format($$select public.admin_set_game_status(%s, 'published')$$, (select v from t.ids where k = 'g1')),
  '没有图标封面不能上架');
select t.fails(format($$select public.admin_update_game(%s, '{"android_url":"ftp://x"}')$$, (select v from t.ids where k = 'g1')),
  '下载地址必须 http(s)');
select t.fails(format($$select public.admin_update_game(%s, '{"icon_media_id":"%s"}')$$, (select v from t.ids where k = 'g1'),
  (select id from public.media where purpose = 'avatar' limit 1)), '头像图片不能当游戏图');

insert into t.ids values ('tag_action', public.admin_save_tag(null, (select id from public.tag_groups where name = '类型'), '动作')::text);
insert into t.ids values ('tag_rpg', public.admin_save_tag(null, (select id from public.tag_groups where name = '类型'), '角色扮演')::text);
select t.fails(format($$select public.admin_save_tag(null, %s, '动作')$$, (select id from public.tag_groups where name = '类型')), '同组重名标签');

select public.admin_update_game((select v::bigint from t.ids where k = 'g1'), jsonb_build_object(
  'icon_media_id', (select v from t.ids where k = 'icon'),
  'cover_media_id', (select v from t.ids where k = 'cover'),
  'screenshot_media_ids', jsonb_build_array((select v from t.ids where k = 'shot')),
  'tag_ids', jsonb_build_array((select v from t.ids where k = 'tag_action'), (select v from t.ids where k = 'tag_rpg'))));
select t.ok((select count(*) = 3 from public.media where purpose = 'game' and bound_at is not null), '游戏图片标记为已使用');
select t.ok((select count(*) = 2 from public.game_tags), '挂上两个标签');
select public.admin_update_game((select v::bigint from t.ids where k = 'g1'),
  jsonb_build_object('tag_ids', jsonb_build_array((select v from t.ids where k = 'tag_rpg'))));
select t.ok((select count(*) = 1 from public.game_tags), '标签整组替换');

-- 草稿：玩家看不到
insert into t.ids values ('g2', public.admin_create_game('{"slug":"draft-game","name":"草稿游戏"}')::text);
select t.login('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) = 0 from public.games), '草稿游戏玩家看不到');
select t.fails(format($$select public.submit_review(%s, 8::smallint)$$, (select v from t.ids where k = 'g1')), '草稿游戏不能评价');

-- 上架
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_game_status((select v::bigint from t.ids where k = 'g1'), 'published');
select t.ok((select release_at is not null from public.games where id = (select v::bigint from t.ids where k = 'g1')), '上架自动填上架时间');
select public.admin_set_featured((select v::bigint from t.ids where k = 'g1'), 1);
select t.fails(format($$select public.admin_set_featured(%s)$$, (select v from t.ids where k = 'g2')), '草稿游戏不能推荐');
select t.ok((select count(*) >= 5 from public.admin_audit_logs where action like 'game.%'), '游戏操作都记了日志');

-- ---------- 玩家评价 ----------
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select count(*) = 1 from public.games), '游客能看到上架游戏');
select t.fails($$select created_by from public.games$$, '游客不能看录入人');
select t.ok((select count(*) = 1 from public.game_featured), '游客能看到推荐');
select t.fails(format($$select public.submit_review(%s, 8::smallint)$$, (select v from t.ids where k = 'g1')), '游客评价');
reset role;
set role authenticated;

select t.login('00000000-0000-0000-0000-00000000000c');
insert into t.ids values ('r_c', public.submit_review((select v::bigint from t.ids where k = 'g1'), 8::smallint, '好玩')::text);
select t.fails(format($$select public.submit_review(%s, 11::smallint)$$, (select v from t.ids where k = 'g1')), '评分超过 10');
select public.submit_review((select v::bigint from t.ids where k = 'g1'), 9::smallint, '更新：很好玩');
select t.ok((select count(*) = 1 from public.game_reviews), '再次提交是修改，不新增');
select t.login('00000000-0000-0000-0000-00000000000d');
insert into t.ids values ('r_d', public.submit_review((select v::bigint from t.ids where k = 'g1'), 4::smallint)::text);
select t.ok((select rating_sum = 13 and rating_count = 2 from public.games where id = (select v::bigint from t.ids where k = 'g1')),
  '评分总和与条数准确');
select t.fails(format($$select public.delete_my_review(%s)$$, (select v from t.ids where k = 'r_c')), '删别人的评价');
select t.fails(format($$update public.game_reviews set rating = 10 where id = %s$$, (select v from t.ids where k = 'r_d')), '直接改评价表');
select public.delete_my_review((select v::bigint from t.ids where k = 'r_d'));
select t.ok((select rating_sum = 9 and rating_count = 1 from public.games where id = (select v::bigint from t.ids where k = 'g1')),
  '删除后评分重算');
select public.submit_review((select v::bigint from t.ids where k = 'g1'), 6::smallint);
select t.ok((select count(*) = 2 from public.game_reviews where deleted_at is null), '删除后可以重新评价');
select t.ok((select review_count = 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000d'), '玩家评价数准确');

-- 管理员删评价
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_delete_review((select v::bigint from t.ids where k = 'r_c'), '广告');
select t.ok((select rating_sum = 6 and rating_count = 1 from public.games where id = (select v::bigint from t.ids where k = 'g1')),
  '管理员删除后评分重算');
select t.login('00000000-0000-0000-0000-00000000000c');
select t.ok((select delete_reason = '广告' from public.game_reviews where id = (select v::bigint from t.ids where k = 'r_c')),
  '本人能看到被删原因');
select t.login('00000000-0000-0000-0000-00000000000d');
select t.ok((select count(*) = 0 from public.game_reviews where id = (select v::bigint from t.ids where k = 'r_c')),
  '别人看不到已删除的评价');

-- ---------- 加权分 ----------
reset role;
select private.recompute_game_scores();
select t.ok((select weighted_score = 6 from public.games where id = (select v::bigint from t.ids where k = 'g1')), '加权分计算');
set role authenticated;

-- ---------- 活动 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('a1', public.admin_save_activity(null, jsonb_build_object('title', '开服活动', 'is_visible', true,
  'game_id', (select v from t.ids where k = 'g1'), 'link_url', '/games/qingyun-jian'))::text);
insert into t.ids values ('a2', public.admin_save_activity(null, '{"title":"已结束","is_visible":true,"starts_at":"2020-01-01","ends_at":"2020-02-01"}')::text);
insert into t.ids values ('a3', public.admin_save_activity(null, '{"title":"隐藏的","is_visible":false}')::text);
select t.fails($$select public.admin_save_activity(null, '{"title":"坏链接","link_url":"javascript:alert(1)"}')$$, '活动链接不能是脚本');
select t.login('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) = 1 from public.activities), '玩家只看到正在展示的活动');

-- ---------- 下架与删除 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_game_status((select v::bigint from t.ids where k = 'g1'), 'unpublished');
select t.login('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) = 1 from public.games where status = 'unpublished'), '下架游戏仍可查看详情');
select t.fails(format($$select public.submit_review(%s, 8::smallint)$$, (select v from t.ids where k = 'g1')), '下架游戏不能评价');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_game_status((select v::bigint from t.ids where k = 'g1'), 'deleted');
select t.ok((select count(*) = 0 from public.game_featured), '删除游戏同时取消推荐');
select t.fails(format($$select public.admin_set_game_status(%s, 'published')$$, (select v from t.ids where k = 'g1')), '已删除的不能再上架');
select t.login('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) = 0 from public.games), '已删除的游戏玩家看不到');

reset role;
drop schema t cascade;
\echo 第 2 批测试全部通过
