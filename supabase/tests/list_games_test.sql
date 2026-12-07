-- 前台游戏列表 list_games：排序、标签组合筛选、搜索、游标分页、今日游戏、推荐。在第 2 批测试之后运行。
\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema t;
grant usage on schema t to anon, authenticated;
create function t.ok(p_cond boolean, p_hint text) returns void language plpgsql as $$
begin if p_cond is not true then raise exception '检查不通过：%', p_hint; end if; end $$;
create function t.login(p_uid uuid, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'aal', p_aal, 'role', 'authenticated')::text, false);
$$;
grant execute on all functions in schema t to anon, authenticated;

-- 管理员建 4 款游戏：A、B、C 上架，D 草稿
set role authenticated;
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
do $$
declare
  v_icon uuid := public.register_upload('game/2026/12/l-icon.webp', 'game', 'image/webp', 1000);
  v_cover uuid := public.register_upload('game/2026/12/l-cover.webp', 'game', 'image/webp', 1000);
  v_g bigint;
  v_tag_a bigint := public.admin_save_tag(null, (select id from public.tag_groups where name = '题材'), '仙侠');
  v_tag_b bigint := public.admin_save_tag(null, (select id from public.tag_groups where name = '平台'), '手机');
  r record;
begin
  for r in select * from (values
      ('list-a', '青云剑', '2020-01-01T00:00:00Z', jsonb_build_array(v_tag_a, v_tag_b), true),
      ('list-b', '青丘狐', '2021-01-01T00:00:00Z', jsonb_build_array(v_tag_a), true),
      ('list-c', '赤焰',   null,                   jsonb_build_array(v_tag_b), true),
      ('list-d', '青草稿', null,                   '[]'::jsonb, false)) v(slug, name, rel, tags, pub)
  loop
    v_g := public.admin_create_game(jsonb_build_object('slug', r.slug, 'name', r.name, 'icon_media_id', v_icon,
             'cover_media_id', v_cover, 'tag_ids', r.tags, 'release_at', coalesce(r.rel, '')));
    if r.pub then perform public.admin_set_game_status(v_g, 'published'); end if;
  end loop;
end $$;
select public.admin_set_featured((select id from public.games where slug = 'list-b'), 1);
reset role;
-- 评分：A 平均 8（1 条），B 平均 6（1 条）
update public.games set rating_sum = 8, rating_count = 1 where slug = 'list-a';
update public.games set rating_sum = 6, rating_count = 1 where slug = 'list-b';
select private.recompute_game_scores();

select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok((select count(*) = 3 from public.list_games('weighted')), '游戏库只列上架游戏');
select t.ok((select array_agg(slug) = '{list-a,list-b,list-c}' from public.list_games('rating')), '评分最高排序（没评分的在最后）');
select t.ok((select array_agg(slug) = '{list-c,list-b,list-a}' from public.list_games('latest')), '最新上架排序');
select t.ok((select count(*) = 2 from public.list_games('weighted', p_query => '青')), '名称模糊搜索不含草稿');
select t.ok((select count(*) = 1 from public.list_games('weighted', p_query => '狐')), '名称模糊搜索');
select t.ok((select count(*) = 0 from public.list_games('weighted', p_query => '%')), '搜索时 % 当普通字符');
select t.ok((select count(*) = 2 from public.list_games('weighted',
  p_tag_ids => array[(select id from public.tags where name = '仙侠')])), '单个标签筛选');
select t.ok((select array_agg(slug) = '{list-a}' from public.list_games('weighted',
  p_tag_ids => array[(select id from public.tags where name = '仙侠'), (select id from public.tags where name = '手机')])),
  '多个标签同时满足');
select t.ok((select array_agg(slug) = '{list-c}' from public.list_games('today')), '今日游戏只看上架时间');
select t.ok((select array_agg(slug) = '{list-b}' from public.list_games('featured')), '推荐');
select t.ok((select tags @> '{仙侠,手机}' from public.list_games('weighted') where slug = 'list-a'), '卡片带标签');

-- 游标分页：每页 1 条，翻 3 页不重复不遗漏
create temp table pages (slug text);
do $$
declare v_val text; v_id bigint; r record; i int;
begin
  for i in 1..4 loop
    select * into r from public.list_games('rating', p_after_value => v_val, p_after_id => v_id, p_limit => 1);
    exit when r.id is null;
    insert into pages values (r.slug);
    v_val := r.sort_value; v_id := r.id;
  end loop;
end $$;
select t.ok((select array_agg(slug) = '{list-a,list-b,list-c}' from pages), '游标分页不重复不遗漏');
reset role;

drop schema t cascade;
\echo 游戏列表测试全部通过
