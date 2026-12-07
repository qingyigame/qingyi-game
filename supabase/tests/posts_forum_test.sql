-- 第 3 批权限测试（论坛：帖子、评论、点赞、收藏、@、举报）。在前面的测试之后运行。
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

-- 准备：玩家 E、G，管理员 M 建一款上架游戏
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@test'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000e1');
select public.create_my_profile('论坛小E', 1::smallint);
select t.login('00000000-0000-0000-0000-0000000000e2');
select public.create_my_profile('论坛小G', 3::smallint);

select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"forum-game","name":"论坛游戏"}')::text);
insert into t.ids values ('g2', public.admin_create_game('{"slug":"forum-draft","name":"草稿论坛"}')::text);
select public.admin_update_game(t.v('g')::bigint, jsonb_build_object(
  'icon_media_id', public.register_upload('game/2026/12/f-icon.webp', 'game', 'image/webp', 1000),
  'cover_media_id', public.register_upload('game/2026/12/f-cover.webp', 'game', 'image/webp', 1000),
  'release_at', '2020-01-01T00:00:00Z'));
select public.admin_set_game_status(t.v('g')::bigint, 'published');

-- ---------- 表不能直接读写 ----------
select t.login('00000000-0000-0000-0000-0000000000e1');
select t.fails($$insert into public.posts (game_id, author_user_id, category, title) values (1, auth.uid(), 'general', 'x')$$, '直接写帖子表');
select t.ok((select count(*) = 0 from public.posts), '玩家直接读帖子表读不到');
select t.fails($$update public.posts set like_count = 999$$, '直接改点赞数');
select t.fails($$insert into public.post_likes (user_id, post_id) values (auth.uid(), 1)$$, '直接写点赞表');

-- ---------- 发帖 ----------
select t.fails(format($$select public.create_post(%s, 'general', '草稿游戏', '')$$, t.v('g2')), '草稿游戏不能发帖');
select t.fails(format($$select public.create_post(%s, 'announcement', '冒充公告', '')$$, t.v('g')), '玩家不能发公告');
select t.fails(format($$select public.create_post(%s, 'general', '%s', '')$$, t.v('g'), repeat('长', 41)), '标题超过 40 字');
select t.fails(format($$select public.create_post(%s, 'general', '   ', '')$$, t.v('g')), '空标题');
select t.fails(format($$select public.create_post(%s, 'bad', '分类不对', '')$$, t.v('g')), '未知分类');
insert into t.ids values
  ('img1', public.register_upload('post/2026/12/1.webp', 'post', 'image/webp', 1000)::text),
  ('img2', public.register_upload('post/2026/12/2.webp', 'post', 'image/webp', 1000)::text),
  ('key', gen_random_uuid()::text);
insert into t.ids values ('p1', public.create_post(t.v('g')::bigint, 'guide', '新手攻略', '第一段 [图1] 第二段 [图2] @论坛小G 看看',
  array[t.v('img2')::uuid, t.v('img1')::uuid], t.v('key')::uuid)::text);
select t.ok(public.create_post(t.v('g')::bigint, 'guide', '新手攻略', 'x', '{}', t.v('key')::uuid) = t.v('p1')::bigint,
  '同一幂等键只发一条');
select t.ok((select image_keys = '{post/2026/12/2.webp,post/2026/12/1.webp}' from public.get_post(t.v('p1')::bigint)), '图片按顺序');
select t.ok((select comment_count = 0 and is_mine from public.get_post(t.v('p1')::bigint)), '帖子详情');
select t.ok((select post_count = 1 from public.profiles where id = auth.uid()), '发帖数 +1');
select t.fails(format($$select public.create_post(%s, 'general', '十张图', '', array[%s]::uuid[])$$, t.v('g'),
  (select string_agg(quote_literal(gen_random_uuid()), ',') from generate_series(1, 10))), '超过 9 张图');

-- 别人的图片不能用
select t.login('00000000-0000-0000-0000-0000000000e2');
select t.fails(format($$select public.create_post(%s, 'general', '盗图', '', array['%s']::uuid[])$$, t.v('g'), t.v('img1')), '用别人的图片');
select t.ok((select count(*) = 1 from public.content_mentions where mentioned_user_id = auth.uid()), '被 @ 记录');
select t.fails(format($$select public.edit_post(%s, 'general', '改别人的', '')$$, t.v('p1')), '编辑别人的帖子');
select t.fails(format($$select public.delete_post(%s)$$, t.v('p1')), '删除别人的帖子');

-- ---------- 列表 ----------
insert into t.ids values ('p2', public.create_post(t.v('g')::bigint, 'help', '求助', '怎么过第三关')::text);
select t.ok((select array_agg(id order by id) = array[t.v('p1')::bigint, t.v('p2')::bigint] from public.list_posts(t.v('g')::bigint, 'new')), '游戏论坛列表');
select t.ok((select array_agg(id) = array[t.v('p2')::bigint] from public.list_posts(null, 'new', 'help')), '按分类筛选');
select t.ok((select count(*) = 1 from public.list_posts(t.v('g')::bigint, 'new', null, (select created_at::text from public.get_post(t.v('p2')::bigint)), t.v('p2')::bigint)),
  '游标翻页');
select t.fails($$select * from public.list_posts(null, 'bogus')$$, '未知排序');

-- ---------- 评论与回复 ----------
insert into t.ids values ('c1', public.create_comment(t.v('p1')::bigint, '写得好')::text);
select t.login('00000000-0000-0000-0000-0000000000e1');
insert into t.ids values ('r1', public.create_comment(t.v('p1')::bigint, '谢谢', t.v('c1')::bigint)::text);
select t.login('00000000-0000-0000-0000-0000000000e2');
insert into t.ids values ('r2', public.create_comment(t.v('p1')::bigint, '不客气', t.v('r1')::bigint)::text);
select t.ok((select count(*) = 0 from public.comments), '玩家直接读评论表读不到');
select t.ok((select reply_count = 2 and jsonb_array_length(replies) = 2 and replies -> 1 ->> 'reply_to' = '论坛小E'
               from public.list_comments(t.v('p1')::bigint)), '回复挂在一级评论下，回复回复时显示「回复 @对方」');
select t.ok((select comment_count = 3 from public.get_post(t.v('p1')::bigint)), '评论数 +3');
select t.fails(format($$select public.create_comment(%s, '   ')$$, t.v('p1')), '空评论');
select t.fails(format($$select public.create_comment(%s, '%s')$$, t.v('p1'), repeat('字', 1001)), '评论超过 1000 字');
select t.fails(format($$select public.delete_comment(%s)$$, t.v('r1')), '删除别人的评论');
select public.delete_comment(t.v('c1')::bigint);
select t.ok((select is_deleted and body = '' and jsonb_array_length(replies) = 2 from public.list_comments(t.v('p1')::bigint)),
  '删除有回复的评论：隐藏正文、保留回复');
select t.ok((select comment_count = 2 from public.get_post(t.v('p1')::bigint)), '删评论后评论数 -1');
select t.fails(format($$select public.create_comment(%s, '回复已删除', %s)$$, t.v('p1'), t.v('c1')), '不能回复已删除评论');

-- ---------- 点赞、收藏 ----------
select t.ok(public.toggle_post_like(t.v('p1')::bigint), '点赞');
select t.ok(public.toggle_post_favorite(t.v('p1')::bigint), '收藏');
select t.ok(public.toggle_comment_like(t.v('r1')::bigint), '评论点赞');
select t.ok((select like_count = 1 and favorite_count = 1 and liked and favorited from public.get_post(t.v('p1')::bigint)), '点赞收藏计数');
select t.ok(not public.toggle_post_like(t.v('p1')::bigint), '再点一次取消赞');
select t.ok((select like_count = 0 from public.get_post(t.v('p1')::bigint)), '取消赞计数');
select t.ok((select count(*) = 1 from public.post_favorites), '只看到自己的收藏');

-- ---------- 编辑 ----------
select t.login('00000000-0000-0000-0000-0000000000e1');
select public.edit_post(t.v('p1')::bigint, 'guide', '新手攻略（修订）', '新正文', array[t.v('img1')::uuid]);
select t.ok((select edited_at is not null and title = '新手攻略（修订）' and image_keys = '{post/2026/12/1.webp}'
               from public.get_post(t.v('p1')::bigint)), '编辑后显示已编辑');

-- ---------- 禁言 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_apply_penalty('00000000-0000-0000-0000-0000000000e2', 'mute', '刷屏', now() + interval '1 day');
select t.login('00000000-0000-0000-0000-0000000000e2');
select t.fails(format($$select public.create_post(%s, 'general', '禁言中', '')$$, t.v('g')), '禁言不能发帖');
select t.fails(format($$select public.create_comment(%s, '禁言中')$$, t.v('p1')), '禁言不能评论');
select t.ok(public.toggle_post_like(t.v('p1')::bigint), '禁言仍可点赞');

-- ---------- 举报 ----------
insert into t.ids values ('rep', public.submit_report('post', t.v('p1'), 'spam', '广告')::text);
select t.fails(format($$select public.submit_report('post', '%s', 'spam')$$, t.v('p1')), '同一内容未处理前不能重复举报');
select t.fails($$select public.submit_report('post', 'abc', 'spam')$$, '举报不存在的帖子');
select t.fails($$select public.submit_report('direct_message', '1', 'spam')$$, '私信举报暂未开放');
select t.fails(format($$select public.submit_report('comment', '%s', 'whatever')$$, t.v('r1')), '举报原因不对');
select t.ok((select count(*) = 1 from public.reports), '只看到自己的举报');
select t.fails(format($$select public.admin_handle_report(%s, 'reject')$$, t.v('rep')), '玩家不能处理举报');
select t.login('00000000-0000-0000-0000-0000000000e1');
select t.ok((select count(*) = 0 from public.reports), '看不到别人的举报');

-- 管理员：删帖 + 处罚 + 结案
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_handle_report(t.v('rep')::bigint, 'remove_content', '广告帖');
select public.admin_handle_report(t.v('rep')::bigint, 'penalty', '发广告', 'warning');
select public.admin_handle_report(t.v('rep')::bigint, 'resolve', '已删帖并警告');
select t.ok((select status = 'resolved' and handled_at is not null from public.reports where id = t.v('rep')::bigint), '举报已处理');
select t.ok((select count(*) = 3 from public.report_actions where report_id = t.v('rep')::bigint), '处理记录');
select t.ok((select count(*) = 1 from public.user_penalties where report_id = t.v('rep')::bigint
               and user_id = '00000000-0000-0000-0000-0000000000e1'), '处罚关联举报');
select t.fails(format($$select public.admin_handle_report(%s, 'reject')$$, t.v('rep')), '已结案不能再改');
select t.fails(format($$update public.report_actions set note = 'x' where report_id = %s$$, t.v('rep')), '处理记录不能改');

-- 删帖后：正文隐藏、评论保留、不能再评论
select t.login('00000000-0000-0000-0000-0000000000e1');
select t.ok((select is_deleted and body = '' and image_keys = '{}' from public.get_post(t.v('p1')::bigint)), '已删除帖子只显示标题');
select t.ok((select count(*) = 1 from public.list_posts(t.v('g')::bigint, 'new')), '已删除帖子不在列表');
select t.ok((select count(*) = 1 from public.list_comments(t.v('p1')::bigint)), '已删除帖子保留评论');
select t.fails(format($$select public.create_comment(%s, '还能评论吗')$$, t.v('p1')), '已删除帖子不能评论');
select t.ok((select post_count = 0 from public.profiles where id = auth.uid()), '删帖后发帖数 -1');

-- ---------- 官方账号 ----------
select t.fails(format($$select public.admin_create_official_post(%s, 'announcement', '冒充', '')$$, t.v('g')), '玩家不能用官方账号');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails(format($$select public.admin_create_official_post(%s, 'announcement', '公告', '')$$, t.v('g')), '管理员未两步验证');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('op', public.admin_create_official_post(t.v('g')::bigint, 'announcement', '开服公告', '明天开服')::text);
select public.admin_official_comment(t.v('p2')::bigint, '请看攻略帖');
select t.login('00000000-0000-0000-0000-0000000000e1');
select t.ok((select author ->> 'type' = 'official' and author ->> 'name' = '论坛游戏运营组' from public.get_post(t.v('op')::bigint)), '官方帖');
select t.ok((select author ->> 'type' = 'official' from public.list_comments(t.v('p2')::bigint)), '官方回复');

-- ---------- 热度、下架、未登录 ----------
reset role;
select private.recompute_hot_scores();
select t.ok((select count(*) = 2 from public.posts where hot_score > 0 and game_id = t.v('g')::bigint), '热度重算');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000e1');
select t.ok((select count(*) = 2 from public.list_posts(null, 'hot') where game_id = t.v('g')::bigint), '综合列表');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_game_status(t.v('g')::bigint, 'unpublished');
select t.login('00000000-0000-0000-0000-0000000000e1');
select t.ok((select count(*) = 0 from public.list_posts(null, 'hot') where game_id = t.v('g')::bigint), '下架游戏不在全站列表');
select t.ok((select count(*) = 2 from public.list_posts(t.v('g')::bigint, 'hot')), '下架游戏论坛仍可浏览');
select t.fails(format($$select public.create_post(%s, 'general', '只读', '')$$, t.v('g')), '下架游戏不能发帖');
select t.fails(format($$select public.create_comment(%s, '只读')$$, t.v('p2')), '下架游戏不能评论');

select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select count(*) = 2 from public.list_posts(t.v('g')::bigint, 'new')), '未登录能看帖子');
select t.ok((select not liked and not is_mine from public.get_post(t.v('p2')::bigint)), '未登录详情');
select t.fails(format($$select public.toggle_post_like(%s)$$, t.v('p2')), '未登录不能点赞');
select t.fails(format($$select public.create_comment(%s, 'x')$$, t.v('p2')), '未登录不能评论');

reset role;
drop schema t cascade;
\echo 第 3 批测试全部通过
