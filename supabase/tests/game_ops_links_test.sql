-- 游戏运营后台：只有两步验证过的管理员能看能改。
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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c4', 'c4@test');
set role authenticated;
select t.login('00000000-0000-0000-0000-0000000000c4'); select public.create_my_profile('运营测', 1::smallint);

-- ---------- 管理员 ----------
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"ops-game","name":"运营后台游戏"}')::text);
select public.admin_save_ops_link(t.v('g')::bigint, '{"url":"https://ops.example.com/","account":"qy","password":"p@ss","note":"代理后台"}');
select t.ok((select password = 'p@ss' and account = 'qy' from public.game_ops_links where game_id = t.v('g')::bigint), '管理员能存能看');
select public.admin_save_ops_link(t.v('g')::bigint, '{"url":"https://ops2.example.com/","account":"qy2"}');
select t.ok((select url = 'https://ops2.example.com/' and password = '' from public.game_ops_links where game_id = t.v('g')::bigint), '再保存是整条覆盖');
select t.ok((select count(*) = 1 from public.game_ops_links), '同一款游戏只有一条');
select t.fails(format($$select public.admin_save_ops_link(%s, '{"url":"ops.example.com"}')$$, t.v('g')), '链接必须 http 开头');
select t.fails($$select public.admin_save_ops_link(999999, '{"url":"https://x.com"}')$$, '游戏不存在');

-- ---------- 玩家、未两步验证的管理员、游客 ----------
select t.login('00000000-0000-0000-0000-0000000000c4');
select t.ok((select count(*) = 0 from public.game_ops_links), '玩家看不到');
select t.fails(format($$select public.admin_save_ops_link(%s, '{"url":"https://x.com"}')$$, t.v('g')), '玩家不能改');
select t.fails(format($$update public.game_ops_links set password = 'x' where game_id = %s$$, t.v('g')), '玩家不能直接改');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.ok((select count(*) = 0 from public.game_ops_links), '管理员 aal1 看不到');
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select t.fails($$select * from public.game_ops_links$$, '游客不能读');

-- ---------- 删除 ----------
reset role;
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select public.admin_delete_ops_link(t.v('g')::bigint);
select t.ok((select count(*) = 0 from public.game_ops_links), '能删');
select t.fails(format($$select public.admin_delete_ops_link(%s)$$, t.v('g')), '删不存在的报错');

reset role;
select t.ok((select bool_and(detail::text not like '%p@ss%') from public.admin_audit_logs where action = 'ops_link.save'), '操作日志不记密码');
drop schema t cascade;
\echo 游戏运营后台测试全部通过
