-- 第 1 批权限测试。在空库上：先跑 _local_supabase_stub.sql，再跑全部迁移，最后跑本文件。
-- 任何一条不符合预期都会报错退出；全部通过时最后打印「第 1 批测试全部通过」。
\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema t;
grant usage on schema t to anon, authenticated;
-- 执行一段 SQL，期望它失败；成功了就报错
create function t.fails(p_sql text, p_hint text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then return; end;
  raise exception '本应失败却成功了：%', p_hint;
end $$;
create function t.ok(p_cond boolean, p_hint text) returns void language plpgsql as $$
begin if p_cond is not true then raise exception '检查不通过：%', p_hint; end if; end $$;
grant execute on all functions in schema t to anon, authenticated;
-- 切换身份
create function t.login(p_uid uuid, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'aal', p_aal, 'role', 'authenticated')::text, false);
$$;
grant execute on function t.login(uuid, text) to anon, authenticated;

-- 准备数据：玩家 A、B，管理员 M
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test'),
  ('00000000-0000-0000-0000-00000000000f', 'admin@test');
insert into public.admin_users (user_id, display_name) values ('00000000-0000-0000-0000-00000000000f', '超管');
insert into auth.sessions (user_id) values ('00000000-0000-0000-0000-00000000000b');

-- ---------- 玩家 A ----------
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000a');
select public.create_my_profile('青衣小A', 3::smallint);
select t.fails($$select public.create_my_profile('再来一次', 1::smallint)$$, '重复建资料');
select public.update_my_settings('female', '2000-01-02', '吉隆坡', false, true, false, 'everyone', true, true, true);
select t.ok((select count(*) = 1 from public.user_settings), 'A 只能看到自己的设置');
select public.update_my_profile(p_nickname => '青衣大A');
select t.fails($$select public.update_my_profile(p_nickname => '青衣中A')$$, '30 天内第二次改昵称');
select public.update_my_profile(p_bio => '你好');
-- 图片登记
select t.fails($$select public.register_upload('avatar/x1.webp', 'avatar', 'image/webp', 2000000)$$, '头像超过 1MB');
select t.fails($$select public.register_upload('game/x2.webp', 'game', 'image/webp', 1000)$$, '玩家上传游戏图');
select public.register_upload('chat/x3.webp', 'chat', 'image/webp', 1000);
select t.ok((select bucket = 'private' from public.media where object_key = 'chat/x3.webp'), '聊天图在私有桶');
-- 搜索历史只留 20 条
select public.record_search('游戏' || g) from generate_series(1, 25) g;
select t.ok((select count(*) = 20 from public.user_search_history), '搜索历史最多 20 条');
-- 不能直接改表
select t.fails($$update public.profiles set points_balance = 99999$$, '直接改积分');
select t.fails($$insert into public.user_penalties (user_id, type, reason, admin_id) values (auth.uid(), 'warning', 'x', auth.uid())$$, '直接写处罚');
select t.fails($$select public.admin_set_setting('site.open', 'true', true)$$, '玩家调用后台函数');
reset role;

-- ---------- 玩家 B ----------
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000b');
select t.fails($$select public.create_my_profile('青衣大a', 1::smallint)$$, '昵称不区分大小写重复');
select t.fails($$select public.create_my_profile('官方小号', 1::smallint)$$, '保留词昵称');
select t.fails($$select public.create_my_profile('X', 1::smallint)$$, '昵称太短');
-- B 用 A 上传的图片当头像
select t.fails(format('select public.create_my_profile(%L, null, %L)', '小B',
  (select id from public.media limit 1)), '用别人的图片当头像');
select public.register_upload('avatar/b1.webp', 'avatar', 'image/webp', 1000);
select public.create_my_profile('小B', 5::smallint, (select id from public.media where object_key = 'avatar/b1.webp'));
select t.ok((select count(*) = 1 from public.media), 'B 只看到自己的图片，看不到 A 的');
select t.ok((select count(*) = 1 from public.user_settings), 'B 只看到自己的设置');
select t.ok((select birthday = '2000-01-02' and gender is null and location is null
             from public.get_profile((select player_code from public.profiles where nickname = '青衣大A'))),
            '主页只显示对方公开的字段');
select t.fails($$select public.admin_apply_penalty('00000000-0000-0000-0000-00000000000a', 'warning', 'x')$$, '玩家处罚别人');
reset role;

-- ---------- 游客 ----------
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select t.ok((select count(*) = 2 from (select id, nickname, player_code from public.profiles) x), '游客能看公开资料');
select t.fails($$select points_balance from public.profiles$$, '游客读非公开字段');
select t.fails($$select deletion_requested_at from public.profiles$$, '游客读注销状态');
select t.ok((select count(*) = 1 from public.media where object_key = 'avatar/b1.webp'), '游客能查到已用上的头像路径');
select t.fails($$select uploader_id from public.media$$, '游客读图片上传人');
select t.fails($$select * from public.user_settings$$, '游客读设置');
select t.fails($$select public.create_my_profile('游客', 1::smallint)$$, '游客建资料');
select t.ok((select count(*) = 0 from public.site_settings), '游客看不到非公开设置');
select t.ok((select count(*) = 1 from public.media), '游客只看到已用上的公开图片（B 的头像），看不到 A 的聊天图');
reset role;

-- ---------- 管理员 ----------
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails($$select public.admin_set_setting('site.open', 'true', true)$$, '管理员未完成两步验证');
select t.ok((select count(*) = 0 from public.admin_users), '未完成两步验证看不到管理员表');
select t.ok(public.am_i_admin(), '输完密码就能知道自己是管理员');
select t.fails($$select public.create_my_profile('管理员玩家', 1::smallint)$$, '管理员建玩家资料');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_set_setting('site.registration_open', 'false', true);
select public.admin_apply_penalty('00000000-0000-0000-0000-00000000000b', 'temp_ban', '刷屏', now() + interval '3 days');
select public.admin_apply_penalty('00000000-0000-0000-0000-00000000000a', 'mute', '辱骂', now() + interval '1 day');
select t.ok((select count(*) = 3 from public.admin_audit_logs), '后台操作都记了日志');
select t.fails($$delete from public.admin_audit_logs$$, '删除日志');
select t.ok((select count(*) = 2 from public.user_restrictions), '管理员能看全部禁言封禁');
reset role;
select t.ok((select count(*) = 0 from auth.sessions where user_id = '00000000-0000-0000-0000-00000000000b'), '封禁后会话被吊销');
select t.fails($$update public.admin_audit_logs set action = 'x'$$, '数据库所有者也不能改日志');

-- ---------- 被封禁 / 被禁言 ----------
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000b');
select t.fails($$select public.update_my_profile(p_bio => '我回来了')$$, '封禁中改资料');
select t.ok((select banned_until > now() from public.user_restrictions), '本人能看到自己的封禁状态');
select t.ok((select count(*) = 1 from public.user_penalties), '本人只看到自己的处罚');
reset role;

-- 解除处罚
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_revoke_penalty((select id from public.user_penalties where type = 'temp_ban'));
reset role;
select t.ok((select banned_until is null from public.user_restrictions
             where user_id = '00000000-0000-0000-0000-00000000000b'), '解除后封禁状态清空');

drop schema t cascade;
\echo 第 1 批测试全部通过
