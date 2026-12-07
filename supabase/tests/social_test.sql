-- 第 4 批权限测试（关注、好友、拉黑、好友验证、互动通知、系统通知）。在论坛测试之后运行。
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
create function t.code(p_n text) returns text language sql security definer as $$
  select player_code from public.profiles where id = ('00000000-0000-0000-0000-0000000000' || p_n)::uuid $$;
create function t.unread(p_kind text) returns integer language sql security definer as $$
  select count(*)::integer from public.interaction_notifications where kind = p_kind and not is_read and recipient_id = '00000000-0000-0000-0000-0000000000a1' $$;
grant execute on all functions in schema t to anon, authenticated;

-- 三位玩家：A1、A2、A3
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@test'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@test'),
  ('00000000-0000-0000-0000-0000000000a3', 'a3@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000a1'); select public.create_my_profile('社交甲', 1::smallint);
select t.login('00000000-0000-0000-0000-0000000000a2'); select public.create_my_profile('社交乙', 2::smallint);
select t.login('00000000-0000-0000-0000-0000000000a3'); select public.create_my_profile('社交丙', 3::smallint);

-- ---------- 表不能直接写 ----------
select t.fails($$insert into public.follows (follower_id, followee_user_id) values (auth.uid(), '00000000-0000-0000-0000-0000000000a1')$$, '直接写关注表');
select t.fails($$insert into public.friendships values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a3')$$, '直接写好友表');
select t.fails($$insert into public.interaction_notifications (recipient_id, kind, object_type) values (auth.uid(), 'like', 'post')$$, '直接写通知');

-- ---------- 关注 → 互关成好友 ----------
select t.fails(format($$select public.follow(%L)$$, t.code('a3')), '关注自己');
select public.follow(t.code('a1'));                       -- 丙关注甲
select public.follow(t.code('a1'));                       -- 重复关注无副作用
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select follower_count = 1 from public.profiles where id = auth.uid()), '粉丝数');
select t.ok((select actor_count = 1 and kind = 'new_follower' from public.list_notifications('friend')), '新粉丝通知');
select public.follow(t.code('a3'));                       -- 甲回关丙 → 好友
select t.ok((select is_friend and i_follow and follows_me from public.get_relation(t.code('a3'))), '互关即好友');
select t.ok((select friend_count = 1 from public.profiles where id = auth.uid()), '好友数');
select t.ok((select count(*) = 1 from public.list_relations(t.code('a1'), 'friends')), '好友列表');
select t.fails(format($$select * from public.list_relations(%L, 'friends')$$, t.code('a3')), '看别人的好友列表');
select t.ok((select count(*) = 1 from public.list_relations(t.code('a3'), 'followers')), '粉丝列表公开');
select public.unfollow(t.code('a3'));
select t.ok((select not is_friend from public.get_relation(t.code('a3'))), '取消关注解除好友');
select t.ok((select friend_count = 0 from public.profiles where id = auth.uid()), '好友数回到 0');

-- ---------- 好友验证 ----------
select t.login('00000000-0000-0000-0000-0000000000a2');
insert into t.ids values ('req', public.send_friend_request(t.code('a1'), '一起玩')::text);
select t.fails(format($$select public.send_friend_request(%L)$$, t.code('a1')), '重复发验证');
select t.fails(format($$select public.respond_friend_request(%s, 'accept')$$, t.v('req')), '自己接受自己发的');
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.fails(format($$select public.send_friend_request(%L)$$, t.code('a2')), '对方已发验证时不能反向再发');
select t.ok((select request_status = 'pending' and preview = '一起玩' from public.list_notifications('friend') where kind = 'friend_request'), '收到验证通知');
select public.respond_friend_request(t.v('req')::bigint, 'reject');
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.fails(format($$select public.send_friend_request(%L)$$, t.code('a1')), '被拒 7 天内不能再发');
reset role;
update public.friend_requests set responded_at = now() - interval '8 days' where id = t.v('req')::bigint;
set role authenticated;
insert into t.ids values ('req2', public.send_friend_request(t.code('a1'))::text);
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.respond_friend_request(t.v('req2')::bigint, 'accept');
select t.ok((select is_friend from public.get_relation(t.code('a2'))), '接受验证 = 双方互关成好友');
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.ok((select count(*) = 1 from public.list_notifications('friend') where kind = 'friend_accepted'), '通过验证通知');

-- 私信设置：不接收验证 / 仅我关注的人
select t.login('00000000-0000-0000-0000-0000000000a3');
reset role;
update public.user_settings set dm_policy = 'nobody' where user_id = '00000000-0000-0000-0000-0000000000a3';
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.fails(format($$select public.send_friend_request(%L)$$, t.code('a3')), '对方不接收验证');
reset role;
update public.user_settings set dm_policy = 'following_only' where user_id = '00000000-0000-0000-0000-0000000000a3';
set role authenticated;
select t.fails(format($$select public.send_friend_request(%L)$$, t.code('a3')), '对方只接收他关注的人');

-- ---------- 拉黑 ----------
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.block_user(t.code('a2'));
select t.ok((select not is_friend and not i_follow and not follows_me and i_blocked from public.get_relation(t.code('a2'))), '拉黑解除好友和双向关注');
select t.ok((select count(*) = 1 from public.list_relations(t.code('a1'), 'blocked')), '拉黑名单');
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.ok((select blocked_me from public.get_relation(t.code('a1'))), '知道被拉黑');
select t.fails(format($$select public.follow(%L)$$, t.code('a1')), '被拉黑不能关注');
select t.fails(format($$select public.send_friend_request(%L)$$, t.code('a1')), '被拉黑不能发验证');
select t.ok((select count(*) = 0 from public.blocks), '看不到别人的拉黑名单');

-- ---------- 论坛互动通知 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"social-game","name":"社交游戏"}')::text);
select public.admin_update_game(t.v('g')::bigint, jsonb_build_object(
  'icon_media_id', public.register_upload('game/2026/12/s-icon.webp', 'game', 'image/webp', 1000),
  'cover_media_id', public.register_upload('game/2026/12/s-cover.webp', 'game', 'image/webp', 1000),
  'release_at', '2020-01-01T00:00:00Z'));
select public.admin_set_game_status(t.v('g')::bigint, 'published');

select t.login('00000000-0000-0000-0000-0000000000a1');
insert into t.ids values ('p', public.create_post(t.v('g')::bigint, 'general', '甲的帖子', '@社交丙 @社交乙 来看')::text);
select t.login('00000000-0000-0000-0000-0000000000a3');
select t.ok((select count(*) = 1 from public.list_notifications('reply') where kind = 'mention'), '@ 通知');
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.fails(format($$select public.create_comment(%s, '我来了')$$, t.v('p')), '被帖子作者拉黑不能评论');
select public.toggle_post_like(t.v('p')::bigint);                -- 被拉黑仍可点赞，但甲不收到通知
select t.login('00000000-0000-0000-0000-0000000000a3');
insert into t.ids values ('c', public.create_comment(t.v('p')::bigint, '好帖')::text);
select public.toggle_post_like(t.v('p')::bigint);
select public.toggle_post_like(t.v('p')::bigint);                -- 取消
select public.toggle_post_like(t.v('p')::bigint);                -- 再点，不重复计数
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select count(*) = 1 from public.list_notifications('reply') where kind = 'reply' and post_id = t.v('p')::bigint), '评论通知帖子作者');
select t.ok((select actor_count = 1 from public.list_notifications('like') where kind = 'like'), '点赞聚合：被拉黑者不计入、重复点赞不重复计数');
select public.create_comment(t.v('p')::bigint, '谢谢', t.v('c')::bigint);
select public.toggle_comment_like(t.v('c')::bigint);
select t.login('00000000-0000-0000-0000-0000000000a3');
select t.ok((select count(*) = 1 from public.list_notifications('reply') where kind = 'reply'), '回复通知评论作者');
select t.ok((select count(*) = 1 from public.list_notifications('like') where object_type = 'comment'), '评论点赞通知');
select t.ok((select reply >= 1 and "like" = 1 from public.my_unread_counts()), '未读数');
select public.mark_notifications_read('reply');
select t.ok((select reply = 0 from public.my_unread_counts()), '标记已读');
select public.toggle_post_like(t.v('p')::bigint);  -- 取消
-- 通知开关：关掉点赞通知
reset role;
update public.user_settings set notify_like = false where user_id = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000a3');
select public.toggle_post_favorite(t.v('p')::bigint);
select t.ok(t.unread('favorite') = 0, '关掉点赞收藏通知后不再通知');
select t.ok((select count(*) = 0 from public.interaction_notifications where recipient_id <> auth.uid()), '只能看自己的通知');

-- ---------- 系统通知 ----------
select t.fails($$select public.admin_send_system_notification('冒充', '')$$, '玩家不能发系统通知');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('s1', public.admin_send_system_notification('全站公告', '欢迎')::text);
insert into t.ids values ('s2', public.admin_send_system_notification('给丙的', '你好', array[t.code('a3')])::text);
select public.admin_send_system_notification('明天的', '', null, now() + interval '1 day');
select t.fails($$select public.admin_send_system_notification('坏 ID', '', array['QY00000000'])$$, '玩家 ID 不存在');
select t.login('00000000-0000-0000-0000-0000000000a3');
select t.ok((select count(*) = 2 from public.list_system_notifications()), '看到全站 + 给我的，看不到未到时间的');
select t.ok((select system = 2 from public.my_unread_counts()), '系统通知未读数');
select public.mark_system_notifications_read();
select t.ok((select system = 0 from public.my_unread_counts()), '系统通知已读');
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.ok((select count(*) = 1 from public.list_system_notifications()), '看不到发给别人的');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_revoke_system_notification(t.v('s1')::bigint);
select t.login('00000000-0000-0000-0000-0000000000a2');
select t.ok((select count(*) = 0 from public.list_system_notifications()), '撤回后立即看不到');

-- 未登录
select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select count(*) = 1 from public.list_relations(t.code('a1'), 'followers')), '未登录能看粉丝列表');
select t.fails(format($$select public.follow(%L)$$, t.code('a1')), '未登录不能关注');

reset role;
select private.social_housekeeping();
drop schema t cascade;
\echo 第 4 批测试全部通过
