-- 第 5 批权限测试（私信、群聊）。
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
create function t.as(p_n text) returns void language sql as $$
  select t.login(('00000000-0000-0000-0000-0000000000' || p_n)::uuid) $$;
grant execute on all functions in schema t to anon, authenticated;

-- 四位玩家 B1–B4；B1、B2、B3 互为好友，B4 只是 B1 的好友
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'b1@test'), ('00000000-0000-0000-0000-0000000000b2', 'b2@test'),
  ('00000000-0000-0000-0000-0000000000b3', 'b3@test'), ('00000000-0000-0000-0000-0000000000b4', 'b4@test');
set role authenticated;
select t.as('b1'); select public.create_my_profile('聊天一', 1::smallint);
select t.as('b2'); select public.create_my_profile('聊天二', 2::smallint);
select t.as('b3'); select public.create_my_profile('聊天三', 3::smallint);
select t.as('b4'); select public.create_my_profile('聊天四', 4::smallint);
select t.as('b1'); select public.follow(t.code('b2')); select public.follow(t.code('b3')); select public.follow(t.code('b4'));
select t.as('b2'); select public.follow(t.code('b1')); select public.follow(t.code('b3'));
select t.as('b3'); select public.follow(t.code('b1')); select public.follow(t.code('b2'));
select t.as('b4'); select public.follow(t.code('b1'));

-- ---------- 表不能直接读写 ----------
select t.fails($$select * from public.direct_conversations$$, '直接读会话表');
select t.ok((select count(*) = 0 from public.direct_messages), '直接读私信表读不到');
select t.fails($$insert into public.group_members (group_id, user_id) values (1, auth.uid())$$, '直接加入群');

-- ---------- 私信 ----------
select t.fails(format($$select public.open_direct_conversation(%L)$$, t.code('b2')), '非好友不能开私信');
select t.as('b1');
insert into t.ids values ('dm', public.open_direct_conversation(t.code('b2'))::text);
select t.ok(public.open_direct_conversation(t.code('b2')) = t.v('dm')::bigint, '每两人只有一个会话');
insert into t.ids values ('m1', public.send_direct_message(t.v('dm')::bigint, '你好')::text);
select t.fails(format($$select public.send_direct_message(%s, '   ')$$, t.v('dm')), '空消息');
select t.fails(format($$select public.send_direct_message(%s, 'x', '%s')$$, t.v('dm'), gen_random_uuid()), '无效图片');
insert into t.ids values ('img', public.register_upload('chat/2026/12/a.webp', 'chat', 'image/webp', 1000)::text);
select public.send_direct_message(t.v('dm')::bigint, '', t.v('img')::uuid);
select t.as('b2');
select t.ok((select unread = 2 and last_preview = '[图片]' from public.list_direct_conversations()), '对方未读 2 条');
select t.ok((select direct = 2 from public.my_chat_unread()), '私信红点');
select t.ok(public.chat_media_key(t.v('img')::uuid) = 'chat/2026/12/a.webp', '会话双方能看聊天图片');
select t.ok((select count(*) = 2 from public.list_direct_messages(t.v('dm')::bigint)), '读消息');
select public.mark_direct_read(t.v('dm')::bigint);
select t.ok((select unread = 0 from public.list_direct_conversations()), '已读');
select t.fails(format($$select public.recall_direct_message(%s)$$, t.v('m1')), '不能撤回别人的');
select t.as('b3');
select t.fails(format($$select public.send_direct_message(%s, '插话')$$, t.v('dm')), '外人不能往会话里发');
select t.ok((select count(*) = 0 from public.list_direct_messages(t.v('dm')::bigint)), '外人读不到会话');
select t.ok(public.chat_media_key(t.v('img')::uuid) is null, '外人拿不到聊天图片');

-- 撤回、隐藏、删除会话
select t.as('b1');
select public.recall_direct_message(t.v('m1')::bigint);
select t.ok((select recalled and body = '' from public.list_direct_messages(t.v('dm')::bigint) where id = t.v('m1')::bigint), '撤回后正文清空');
reset role;
update public.direct_messages set created_at = now() - interval '3 minutes' where conversation_id = t.v('dm')::bigint and not (recalled_at is not null);
set role authenticated;
select t.fails(format($$select public.recall_direct_message(%s)$$, (select max(id) from public.list_direct_messages(t.v('dm')::bigint))), '超过 2 分钟不能撤回');
select public.hide_direct_message((select max(id) from public.list_direct_messages(t.v('dm')::bigint)));
select t.ok((select count(*) = 1 from public.list_direct_messages(t.v('dm')::bigint)), '隐藏只对自己');
select t.as('b2');
select t.ok((select count(*) = 2 from public.list_direct_messages(t.v('dm')::bigint)), '对方仍能看到');
select public.clear_direct_conversation(t.v('dm')::bigint);
select t.ok((select count(*) = 0 from public.list_direct_conversations()), '删除会话后列表里没有');
select t.as('b1');
select public.send_direct_message(t.v('dm')::bigint, '还在吗');
select t.as('b2');
select t.ok((select count(*) = 1 from public.list_direct_conversations()), '有新消息会话重新出现');
select t.ok((select count(*) = 1 from public.list_direct_messages(t.v('dm')::bigint)), '只看到清空之后的');

-- 禁言、拉黑、解除好友
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_apply_penalty('00000000-0000-0000-0000-0000000000b2', 'mute', '刷屏', now() + interval '1 day');
select t.as('b2');
select t.fails(format($$select public.send_direct_message(%s, '禁言中')$$, t.v('dm')), '禁言不能私信');
select t.as('b1');
select public.block_user(t.code('b2'));
select t.fails(format($$select public.send_direct_message(%s, '拉黑后')$$, t.v('dm')), '拉黑后不能私信');
select public.unblock_user(t.code('b2'));
select t.fails(format($$select public.send_direct_message(%s, '解除拉黑后')$$, t.v('dm')), '解除拉黑不恢复好友，仍不能私信');

-- ---------- 群聊 ----------
select t.fails(format($$select public.create_group('群', array[%L])$$, t.code('b2')), '只能邀请好友（B1、B2 已不是好友）');
insert into t.ids values ('g', public.create_group('测试群', array[t.code('b3'), t.code('b4')])::text);
select t.ok((select member_count = 1 and role = 'owner' from public.list_my_groups() where id = t.v('g')::bigint), '建群后只有群主');
insert into t.ids values ('before', public.send_group_message(t.v('g')::bigint, '入群前的消息')::text);
select t.as('b3');
select t.ok((select request_status = 'pending' from public.list_notifications('friend') where kind = 'group_invite'), '收到群邀请通知');
select t.fails(format($$select public.send_group_message(%s, '还没进群')$$, t.v('g')), '未入群不能发');
select public.respond_group_invitation((select object_id from public.list_notifications('friend') where kind = 'group_invite'), 'accept');
select t.ok((select count(*) = 0 from public.list_group_messages(t.v('g')::bigint) where id = t.v('before')::bigint), '看不到入群前的消息');
select t.ok((select count(*) = 1 from public.list_group_messages(t.v('g')::bigint) where kind = 'system'), '看到「加入了群聊」');
insert into t.ids values ('gm', public.send_group_message(t.v('g')::bigint, '大家好')::text);
-- 普通成员邀请：B3 邀请 B2（好友）
select public.invite_to_group(t.v('g')::bigint, array[t.code('b2')]);
select t.fails(format($$select public.update_group(%s, '改名')$$, t.v('g')), '普通成员不能改群名');
select t.as('b1');
select t.ok((select unread = 1 from public.list_my_groups()), '群未读（系统提示不算）');
select public.update_group(t.v('g')::bigint, null, null, false);
select t.as('b3');
select t.fails(format($$select public.invite_to_group(%s, array[%L])$$, t.v('g'), t.code('b1')), '群主关闭成员邀请后不能邀请');
select t.fails(format($$select public.delete_group_message(%s)$$, t.v('gm')), '普通成员不能删别人的消息');

-- 管理员
select t.as('b1');
select public.set_group_admin(t.v('g')::bigint, t.code('b3'), true);
select t.as('b3');
select t.fails(format($$select public.delete_group_message(%s)$$, t.v('before')), '管理员不能删群主的消息');
select t.fails(format($$select public.remove_group_member(%s, %L)$$, t.v('g'), t.code('b1')), '管理员不能移出群主');
select public.update_group(t.v('g')::bigint, '新群名');
select t.as('b1');
select public.delete_group_message(t.v('gm')::bigint);
select t.ok((select deleted and body = '' from public.list_group_messages(t.v('g')::bigint) where id = t.v('gm')::bigint), '群主删除成员消息');
select t.fails(format($$select public.leave_group(%s)$$, t.v('g')), '群主退出前要先转让');
select public.transfer_group_owner(t.v('g')::bigint, t.code('b3'));
select public.leave_group(t.v('g')::bigint);
select t.ok((select count(*) = 0 from public.list_my_groups()), '退出后列表没有');
select t.ok((select count(*) = 0 from public.list_group_messages(t.v('g')::bigint)), '退出后读不到');
select t.as('b3');
select t.ok((select my_role = 'owner' and member_count = 1 from public.get_group(t.v('g')::bigint)), '转让成功');

-- 群满 100 人
reset role;
insert into auth.users (id, email) select ('00000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, n || '@x' from generate_series(1, 99) n;
insert into public.profiles (id, player_code, nickname, default_avatar)
  select ('00000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, 'QY9' || lpad(n::text, 5, '0'), '满员' || n, 1 from generate_series(1, 99) n;
insert into public.group_members (group_id, user_id) select t.v('g')::bigint, ('00000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid
  from generate_series(1, 99) n;
set role authenticated;
select t.as('b4');
select t.fails(format($$select public.respond_group_invitation(%s, 'accept')$$,
  (select object_id from public.list_notifications('friend') where kind = 'group_invite')), '群满 100 人不能再进');

-- 解散
select t.as('b3');
select public.dissolve_group(t.v('g')::bigint);
select t.ok((select count(*) = 0 from public.list_my_groups()), '解散后列表没有');
select t.fails(format($$select public.send_group_message(%s, '解散后')$$, t.v('g')), '解散后不能发');

select set_config('request.jwt.claims', '', false);
set role anon;
select t.fails($$select * from public.list_my_groups()$$, '未登录不能看群');

reset role;
drop schema t cascade;
\echo 第 5 批测试全部通过
