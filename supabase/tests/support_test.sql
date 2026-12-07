-- 第 6 批权限测试（客服与工单）。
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
create function t.anon() returns void language sql as $$ select set_config('request.jwt.claims', '{"role":"anon"}', false) $$;
create function t.admin() returns void language sql as $$ select t.login('00000000-0000-0000-0000-00000000000f', 'aal2') $$;
create table t.ids (k text primary key, v text);
grant all on t.ids to anon, authenticated;
create function t.v(p_k text) returns text language sql as $$ select v from t.ids where k = p_k $$;
grant execute on all functions in schema t to anon, authenticated;

-- 令牌（游客 Cookie 里的原文）
insert into t.ids values ('g1', repeat('a', 40)), ('g2', repeat('b', 40));
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@test'), ('00000000-0000-0000-0000-0000000000d2', 'd2@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000d1'); select public.create_my_profile('求助一', 1::smallint);
select t.login('00000000-0000-0000-0000-0000000000d2'); select public.create_my_profile('求助二', 2::smallint);

-- ---------- 表不能直接读写 ----------
select t.fails($$select * from public.support_conversations$$, '直接读客服会话');
select t.fails($$select * from public.support_messages$$, '直接读客服消息');
select t.fails($$insert into public.support_agent_presence (admin_id) values (auth.uid())$$, '直接改在线状态');
select t.ok((select count(*) = 0 from public.support_tickets), '玩家读不到工单表');
set role anon; select t.anon();
select t.fails($$select * from public.support_messages$$, '游客直接读消息');
select t.fails($$select public.support_send('hi')$$, '游客不能用登录接口');
select t.fails($$select public.admin_support_heartbeat()$$, '游客不能当客服');

-- ---------- 客服不在线：玩家留言转工单 ----------
set role authenticated; select t.login('00000000-0000-0000-0000-0000000000d1');
select t.ok((public.support_current() ->> 'id') is null, '还没有会话');
select t.ok((public.support_current() ->> 'agent_online')::boolean = false, '客服不在线');
select public.support_send('充值没到账，请帮忙看看');
insert into t.ids values ('c1', public.support_current() ->> 'id');
select t.ok((public.support_current() -> 'ticket' ->> 'status') = 'open', '离线留言自动建工单');
insert into t.ids values ('t1', public.support_current() -> 'ticket' ->> 'id');
select t.ok((select unread = 1 from public.support_my_conversations()), '系统提示算未读');
select t.ok(public.support_unread() = 1, '红点');
select public.support_mark_read(t.v('c1')::uuid);
select t.ok(public.support_unread() = 0, '已读');
select public.support_send('补充：订单号 123');
select t.ok((select count(*) = 1 from public.support_my_conversations()), '同时只有一个进行中会话');
select t.ok(jsonb_array_length(public.support_get(t.v('c1')::uuid) -> 'messages') = 3, '两条留言 + 一条系统提示');
select t.fails($$select public.support_send(repeat('长', 1001))$$, '超过 1000 字');
select t.fails($$select public.support_send('  ')$$, '空消息');
select t.fails(format($$select public.support_send('x', '%s')$$, gen_random_uuid()), '无效图片');
select t.fails($$select public.admin_support_reply(t.v('c1')::uuid, '我冒充客服')$$, '玩家不能冒充客服');
select t.fails($$select public.admin_set_ticket_status(t.v('t1')::bigint, 'closed')$$, '玩家不能改工单');
-- 图片：本人登记 support 图片才能发
insert into t.ids values ('img', public.register_upload('support/2026/12/a.webp', 'support', 'image/webp', 1000)::text);
select public.support_send('', t.v('img')::uuid);
select t.ok(public.support_media_key(t.v('img')::uuid) = 'support/2026/12/a.webp', '本人能看自己发的客服图');
select t.fails($$select public.support_send('', t.v('img')::uuid)$$, '同一张图不能重复用');

-- 别的玩家看不到
select t.login('00000000-0000-0000-0000-0000000000d2');
select t.ok(public.support_get(t.v('c1')::uuid) is null, '别人看不到我的会话');
select t.ok(public.support_media_key(t.v('img')::uuid) is null, '别人拿不到客服图');
select public.support_mark_read(t.v('c1')::uuid);
select t.ok((select count(*) = 0 from public.support_my_conversations()), '别人列表里没有');

-- ---------- 游客 ----------
set role anon; select t.anon();
select t.ok((public.guest_support_state(t.v('g1')) ->> 'id') is null, '新游客没有会话');
select t.fails($$select public.guest_support_send(t.v('g1'), '', '你好')$$, '第一次必须留邮箱');
select t.fails($$select public.guest_support_send(t.v('g1'), 'not-an-email', '你好')$$, '邮箱格式');
select t.fails($$select public.guest_support_send('short', 'g@test.com', '你好')$$, '令牌太短');
select public.guest_support_send(t.v('g1'), 'G@Test.com', '账号被盗了，登录不上');
insert into t.ids values ('gc', public.guest_support_state(t.v('g1')) ->> 'id');
select t.ok(public.guest_support_state(t.v('g1')) ->> 'guest_email' = 'g@test.com', '邮箱存小写');
select t.ok((public.guest_support_state(t.v('g1')) -> 'ticket' ->> 'status') = 'open', '游客离线留言也建工单');
select t.ok(jsonb_array_length(public.guest_support_poll(t.v('g1'), 0) -> 'messages') = 2, '轮询拿到消息');
select public.guest_support_send(t.v('g1'), '', '再补一句');
select t.ok(jsonb_array_length(public.guest_support_poll(t.v('g1'),
  (select max((m ->> 'id')::bigint) - 1 from jsonb_array_elements(public.guest_support_poll(t.v('g1'), 0) -> 'messages') m)) -> 'messages') = 1,
  '轮询只取新的');
select t.ok((public.guest_support_state(t.v('g2')) ->> 'id') is null, '别的游客令牌看不到');
select t.ok(jsonb_array_length(public.guest_support_poll(t.v('g2'), 0) -> 'messages') = 0, '别的令牌轮询为空');
-- 游客图片
select t.fails($$select public.guest_register_support_upload(t.v('g2'), 'support/2026/12/x.webp', 'image/webp', 100)$$, '没会话不能传图');
select t.fails($$select public.guest_register_support_upload(t.v('g1'), 'support/2026/12/x.webp', 'image/webp', 6000000)$$, '图太大');
insert into t.ids values ('gimg', public.guest_register_support_upload(t.v('g1'), 'support/2026/12/g.webp', 'image/webp', 100)::text);
select public.guest_support_send(t.v('g1'), '', '', t.v('gimg')::uuid);
select t.ok(public.support_media_key(t.v('gimg')::uuid, t.v('g1')) = 'support/2026/12/g.webp', '游客能看自己的图');
select t.ok(public.support_media_key(t.v('gimg')::uuid, t.v('g2')) is null, '别的游客看不到');
select t.ok(public.support_media_key(t.v('gimg')::uuid) is null, '不带令牌看不到');
select t.fails(format($$select public.guest_support_send(%L, '', '', %L)$$, t.v('g2'), t.v('img')), '游客不能用玩家的图');
-- 游客不能调玩家 / 后台接口
select t.fails($$select public.support_claim_guest(t.v('g1'))$$, '游客不能认领');
select t.fails($$select public.admin_list_tickets()$$, '游客不能看工单');

-- ---------- 客服后台 ----------
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails($$select public.admin_support_heartbeat()$$, '没完成两步验证不能当客服');
select t.admin();
select t.ok((select count(*) >= 2 from public.admin_support_conversations('unread') where id in (t.v('c1')::uuid, t.v('gc')::uuid)), '后台看到未读会话');
select t.ok((select is_guest from public.admin_list_tickets() where conversation_id = t.v('gc')::uuid), '工单列表区分游客');
select t.ok((public.admin_support_get(t.v('c1')::uuid) ->> 'user_email') = 'd1@test', '后台看到玩家邮箱');
select public.admin_support_mark_read(t.v('c1')::uuid);
select t.ok((select unread = 0 from public.admin_support_conversations('all') where id = t.v('c1')::uuid), '后台已读');
select public.admin_support_reply(t.v('c1')::uuid, '您好，正在查');
select t.ok((select status = 'in_progress' from public.admin_list_tickets() where id = t.v('t1')::bigint), '客服回复后变处理中');
select public.admin_set_ticket_status(t.v('t1')::bigint, 'resolved', '已补发');
select t.ok((select count(*) = 3 from public.admin_ticket_events(t.v('t1')::bigint)), '状态变化都有记录');
select t.fails($$update public.support_ticket_events set note = 'x'$$, '工单记录不能改');
select t.fails($$select public.admin_set_ticket_status(t.v('t1')::bigint, 'bogus')$$, '无效状态');

-- resolved 后 7 天内回复 → 重开
select t.login('00000000-0000-0000-0000-0000000000d1');
select t.ok(public.support_unread() = 2, '玩家收到客服回复和解决提示');
select public.support_send('还是没到');
select t.ok((public.support_current() -> 'ticket' ->> 'status') = 'open', '解决后回复会重开');

-- 关闭后再留言新建工单
select t.admin();
select public.admin_set_ticket_status(t.v('t1')::bigint, 'closed');
select t.fails($$select public.admin_set_ticket_status(t.v('t1')::bigint, 'open')$$, '关闭的工单不能再改');
select t.login('00000000-0000-0000-0000-0000000000d1');
select public.support_send('又有新问题');
select t.ok((public.support_current() -> 'ticket' ->> 'id')::bigint > t.v('t1')::bigint, '关闭后留言新建工单');

-- ---------- 客服在线：不建工单 ----------
select t.admin();
select public.admin_support_heartbeat('online');
select t.ok((select effective_status = 'online' from public.admin_support_presence()
              where admin_id = '00000000-0000-0000-0000-00000000000f'), '在线');
select t.login('00000000-0000-0000-0000-0000000000d2');
select t.ok((public.support_current() ->> 'agent_online')::boolean, '玩家看到客服在线');
select public.support_send('在线咨询');
select t.ok((public.support_current() -> 'ticket') = 'null'::jsonb, '客服在线时不建工单');
-- 客服手动建单
select t.admin();
insert into t.ids values ('c2', (select id::text from public.admin_support_conversations('open')
                                   where (user_brief ->> 'nickname') = '求助二'));
insert into t.ids values ('t2', public.admin_support_open_ticket(t.v('c2')::uuid)::text);
select t.ok(public.admin_support_open_ticket(t.v('c2')::uuid) = t.v('t2')::bigint, '已有工单不重复建');
select t.ok((select subject = '在线咨询' and status = 'in_progress' from public.admin_list_tickets() where id = t.v('t2')::bigint), '手动建单');
-- 心跳超过 2 分钟算离线
reset role;
update public.support_agent_presence set last_heartbeat_at = now() - interval '3 minutes';
set role authenticated;
select t.ok((select effective_status = 'offline' from public.admin_support_presence()
              where admin_id = '00000000-0000-0000-0000-00000000000f'), '超时离线');
select t.ok(not (public.admin_support_heartbeat('away') ->> 'agent_online')::boolean, '离开状态不算在线');
select public.admin_support_heartbeat('offline');
select public.admin_close_support_conversation(t.v('c2')::uuid);
select t.login('00000000-0000-0000-0000-0000000000d2');
select public.support_send('会话结束后再问');
select t.ok((select count(*) = 2 from public.support_my_conversations()), '结束后再留言开新会话，历史都在');

-- ---------- 游客登录后认领会话 ----------
select public.support_close();
insert into t.ids values ('claimed', public.support_claim_guest(t.v('g1'))::text);
select t.ok(t.v('claimed') = t.v('gc'), '认领游客会话');
select t.ok((select count(*) = 3 from public.support_my_conversations()), '游客会话并入账号历史');
set role anon; select t.anon();
select t.ok((public.guest_support_state(t.v('g1')) ->> 'id') is null, '认领后旧令牌失效');
select t.ok(public.support_media_key(t.v('gimg')::uuid, t.v('g1')) is null, '旧令牌看不到图');
set role authenticated; select t.login('00000000-0000-0000-0000-0000000000d2');
select t.ok(public.support_media_key(t.v('gimg')::uuid) = 'support/2026/12/g.webp', '认领后本人能看图');

-- ---------- 封禁玩家要以游客身份联系（Q28） ----------
reset role;
insert into public.user_restrictions (user_id, banned_until) values ('00000000-0000-0000-0000-0000000000d1', now() + interval '1 day')
  on conflict (user_id) do update set banned_until = excluded.banned_until;
set role authenticated; select t.login('00000000-0000-0000-0000-0000000000d1');
select t.fails($$select public.support_send('解封')$$, '封禁账号走游客');
reset role;
update public.user_restrictions set banned_until = null where user_id = '00000000-0000-0000-0000-0000000000d1';

-- ---------- 定时清理 ----------
set role anon; select t.anon();
select public.guest_support_send(t.v('g2'), 'old@test.com', '很久以前的留言');
reset role;
update public.support_conversations set last_message_at = now() - interval '91 days'
 where guest_token_hash = encode(sha256(convert_to(t.v('g2'), 'UTF8')), 'hex');
update public.support_tickets set status = 'resolved', resolved_at = now() - interval '8 days'
 where conversation_id = t.v('c2')::uuid and status <> 'closed';
select private.support_housekeeping();
select t.ok(not exists (select 1 from public.support_conversations
                         where guest_token_hash = encode(sha256(convert_to(t.v('g2'), 'UTF8')), 'hex')), '游客会话 90 天后删除');
select t.ok((select status = 'closed' from public.support_tickets where id = t.v('t2')::bigint), '解决 7 天后自动关闭');
select t.ok(exists (select 1 from public.support_conversations where id = t.v('c1')::uuid), '玩家会话不删');

drop schema t cascade;
