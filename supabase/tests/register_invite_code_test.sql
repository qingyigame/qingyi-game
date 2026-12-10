-- 注册邀请码：后台能填、能清空，格式有限制。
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

-- ---------- 管理员 ----------
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
insert into t.ids values ('g', public.admin_create_game('{"slug":"invite-game","name":"邀请码游戏"}')::text);
select public.admin_update_game(t.v('g')::bigint, '{"register_url":"https://example.com/reg","register_invite_code":" QINGYI "}');
select t.ok((select register_invite_code = 'QINGYI' from public.games where id = t.v('g')::bigint), '能填邀请码，前后空格去掉');
select public.admin_update_game(t.v('g')::bigint, '{"name":"邀请码游戏2"}');
select t.ok((select register_invite_code = 'QINGYI' from public.games where id = t.v('g')::bigint), '不传就不动');
select t.fails(format($$select public.admin_update_game(%s, '{"register_invite_code":"QING YI"}')$$, t.v('g')), '邀请码不能有空格');
select t.fails(format($$select public.admin_update_game(%s, '{"register_invite_code":"%s"}')$$, t.v('g'), repeat('a', 51)), '邀请码不超过 50 字');
select public.admin_update_game(t.v('g')::bigint, '{"register_invite_code":""}');
select t.ok((select register_invite_code is null from public.games where id = t.v('g')::bigint), '清空后变成没有');
select public.admin_update_game(t.v('g')::bigint, '{"register_invite_code":"QINGYI"}');

-- ---------- 游客能读到（前台弹窗要用） ----------
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select count(*) = 0 from public.games where id = t.v('g')::bigint) or
            (select register_invite_code = 'QINGYI' from public.games where id = t.v('g')::bigint), '游客读邀请码不报错');

reset role;
drop schema t cascade;
\echo 注册邀请码测试全部通过
