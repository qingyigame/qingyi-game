-- 前台「找游戏」列表：推荐、今日游戏、游戏库（多种排序 + 标签组合筛选 + 名称搜索），游标分页。
-- 用调用者身份运行（security invoker），游客和玩家只能看到 RLS 允许的上架游戏。

create function public.list_games(
  p_mode        text default 'weighted',  -- featured 推荐 / today 今日 / weighted 综合 / latest 最新上架 / newest 最新收录 / rating 评分最高 / name 名称
  p_tag_ids     bigint[] default '{}',    -- 必须同时带有这些标签
  p_query       text default null,        -- 名称模糊搜索
  p_after_value text default null,        -- 游标：上一页最后一条的 sort_value
  p_after_id    bigint default null,      -- 游标：上一页最后一条的 id
  p_limit       integer default 20
)
returns table (
  id bigint, slug text, name text, summary text, cover_key text, icon_key text,
  rating_sum integer, rating_count integer, release_at timestamptz, tags text[], sort_value text
)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_q     text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  v_key   text;
  v_dir   text;
  v_cast  text;
  v_sql   text;
  -- 北京时间的今天 0 点
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai';
begin
  if v_q is not null then
    v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  case p_mode
    when 'featured' then v_key := 'f.sort';          v_dir := 'asc';  v_cast := 'integer';
    when 'today'    then v_key := 'g.release_at';    v_dir := 'desc'; v_cast := 'timestamptz';
    when 'weighted' then v_key := 'g.weighted_score'; v_dir := 'desc'; v_cast := 'numeric';
    when 'latest'   then v_key := 'g.release_at';    v_dir := 'desc'; v_cast := 'timestamptz';
    when 'newest'   then v_key := 'g.created_at';    v_dir := 'desc'; v_cast := 'timestamptz';
    when 'rating'   then v_key := 'coalesce(g.rating_sum::numeric / nullif(g.rating_count, 0), -1)'; v_dir := 'desc'; v_cast := 'numeric';
    when 'name'     then v_key := 'g.name';          v_dir := 'asc';  v_cast := 'text';
    else raise exception '未知的排序方式' using errcode = '22023';
  end case;

  v_sql := format($q$
    select g.id, g.slug, g.name, g.summary, c.object_key, i.object_key,
           g.rating_sum, g.rating_count, g.release_at,
           array(select t.name from public.game_tags gt join public.tags t on t.id = gt.tag_id
                  where gt.game_id = g.id and t.is_active order by t.sort, t.id limit 3),
           (%1$s)::text
      from public.games g
      %2$s
      left join public.media c on c.id = g.cover_media_id
      left join public.media i on i.id = g.icon_media_id
     where g.status = 'published'
       and ($1 is null or lower(g.name) like $1)
       and not exists (select 1 from unnest($2) want
                        where not exists (select 1 from public.game_tags gt where gt.game_id = g.id and gt.tag_id = want))
       and ($3 = false or (g.release_at >= $4 and g.release_at < $4 + interval '1 day'))
       and ($5 is null or (%1$s, g.id) %3$s ($5::%4$s, $6))
     order by %1$s %5$s, g.id %5$s
     limit $7
  $q$,
    v_key,
    case when p_mode = 'featured' then
      'join public.game_featured f on f.game_id = g.id and (f.starts_at is null or f.starts_at <= now()) and (f.ends_at is null or f.ends_at > now())'
    else '' end,
    case v_dir when 'desc' then '<' else '>' end,
    v_cast,
    v_dir);

  return query execute v_sql
    using v_q, coalesce(p_tag_ids, '{}'::bigint[]), p_mode = 'today', v_today,
          p_after_value, p_after_id, v_limit;
end;
$$;

grant execute on function public.list_games(text, bigint[], text, text, bigint, integer) to anon, authenticated;
