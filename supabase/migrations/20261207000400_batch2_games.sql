-- 第 2 批：游戏、标签、官方账号、推荐位、评价、活动（8 张表）
-- 设计稿：「青衣游戏 详细数据库设计 v1」第 2 节（2026-12-07 用户确认）
-- 规则同第 1 批：全部开 RLS；浏览器和网站服务端不能直接改表，只能调用数据库函数。

create extension if not exists pg_trgm with schema extensions;

-- ============================================================
-- 表
-- ============================================================

-- 游戏
create table public.games (
  id                   bigint generated always as identity primary key,
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  name                 text not null check (char_length(btrim(name)) between 1 and 40),
  summary              text not null default '' check (char_length(summary) <= 100),
  description          text not null default '' check (char_length(description) <= 5000),
  icon_media_id        uuid references public.media (id),
  cover_media_id       uuid references public.media (id),
  banner_media_ids     uuid[] not null default '{}' check (cardinality(banner_media_ids) <= 10),
  screenshot_media_ids uuid[] not null default '{}' check (cardinality(screenshot_media_ids) <= 20),
  developer            text not null default '' check (char_length(developer) <= 60),
  publisher            text not null default '' check (char_length(publisher) <= 60),
  version_info         text not null default '' check (char_length(version_info) <= 100),
  android_url          text check (android_url ~ '^https?://' and char_length(android_url) <= 500),
  ios_url              text check (ios_url ~ '^https?://' and char_length(ios_url) <= 500),
  register_url         text check (register_url ~ '^https?://' and char_length(register_url) <= 500),
  player_center_url    text check (player_center_url ~ '^https?://' and char_length(player_center_url) <= 500),
  status               text not null default 'draft' check (status in ('draft', 'published', 'unpublished', 'deleted')),
  release_at           timestamptz,
  rating_sum           integer not null default 0 check (rating_sum >= 0),
  rating_count         integer not null default 0 check (rating_count >= 0),
  weighted_score       numeric(6, 3) not null default 0,
  post_count           integer not null default 0 check (post_count >= 0),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid references public.admin_users (user_id),
  -- 上架的游戏必须有上架时间、图标、封面
  constraint games_published_complete check (
    status <> 'published' or (release_at is not null and icon_media_id is not null and cover_media_id is not null)
  )
);
create index games_release_idx  on public.games (status, release_at desc, id desc);
create index games_weighted_idx on public.games (status, weighted_score desc, id desc);
create index games_rating_idx   on public.games (status, (rating_sum::numeric / nullif(rating_count, 0)) desc nulls last, id desc);
create index games_created_idx  on public.games (status, created_at desc, id desc);
create index games_name_trgm_idx   on public.games using gin (lower(name) extensions.gin_trgm_ops);
create index games_name_prefix_idx on public.games (lower(name) text_pattern_ops);

-- 标签组（类型、题材、玩法、平台、游戏状态……）
create table public.tag_groups (
  id        bigint generated always as identity primary key,
  name      text not null unique check (char_length(btrim(name)) between 1 and 20),
  sort      integer not null default 0,
  is_active boolean not null default true
);

-- 标签（同一组里名字唯一）
create table public.tags (
  id        bigint generated always as identity primary key,
  group_id  bigint not null references public.tag_groups (id),
  name      text not null check (char_length(btrim(name)) between 1 and 20),
  sort      integer not null default 0,
  is_active boolean not null default true,
  unique (group_id, name)
);

-- 游戏与标签
create table public.game_tags (
  game_id bigint not null references public.games (id),
  tag_id  bigint not null references public.tags (id),
  primary key (game_id, tag_id)
);
create index game_tags_tag_idx on public.game_tags (tag_id, game_id);

-- 官方账号（每款游戏一个「XX运营组」，不能登录）
create table public.official_accounts (
  id              bigint generated always as identity primary key,
  game_id         bigint not null unique references public.games (id),
  name            text not null check (char_length(btrim(name)) between 1 and 50),
  avatar_media_id uuid references public.media (id),
  follower_count  integer not null default 0 check (follower_count >= 0),
  created_at      timestamptz not null default now()
);

-- 找游戏「推荐」（后台手工精选）
create table public.game_featured (
  game_id    bigint primary key references public.games (id),
  sort       integer not null default 0,
  starts_at  timestamptz,
  ends_at    timestamptz,
  created_by uuid references public.admin_users (user_id),
  created_at timestamptz not null default now(),
  constraint game_featured_period check (starts_at is null or ends_at is null or ends_at > starts_at)
);

-- 评分与评价（D2：可以只打分；D3：不能点赞）
create table public.game_reviews (
  id            bigint generated always as identity primary key,
  game_id       bigint not null references public.games (id),
  user_id       uuid not null references public.profiles (id),
  rating        smallint not null check (rating between 0 and 10),
  content       text not null default '' check (char_length(content) <= 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users (id),
  delete_reason text check (char_length(delete_reason) <= 200)
);
create unique index game_reviews_one_per_user on public.game_reviews (game_id, user_id) where deleted_at is null;
create index game_reviews_game_idx on public.game_reviews (game_id, created_at desc, id desc) where deleted_at is null;
create index game_reviews_user_idx on public.game_reviews (user_id, created_at desc);

-- 活动（D4：可选关联游戏）
create table public.activities (
  id             bigint generated always as identity primary key,
  title          text not null check (char_length(btrim(title)) between 1 and 40),
  subtitle       text not null default '' check (char_length(subtitle) <= 80),
  cover_media_id uuid references public.media (id),
  body           jsonb not null default '{}'::jsonb,
  game_id        bigint references public.games (id),
  link_url       text check (link_url ~ '^(https?://|/)' and char_length(link_url) <= 500),
  starts_at      timestamptz,
  ends_at        timestamptz,
  is_visible     boolean not null default false,
  sort           integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid references public.admin_users (user_id),
  deleted_at     timestamptz,
  constraint activities_period check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create index activities_visible_idx on public.activities (is_visible, starts_at, ends_at, sort) where deleted_at is null;
create index activities_game_idx on public.activities (game_id) where game_id is not null and deleted_at is null;

-- 默认标签组（标签本身在后台添加）
insert into public.tag_groups (name, sort) values
  ('类型', 10), ('题材', 20), ('玩法', 30), ('平台', 40), ('游戏状态', 50);

-- ============================================================
-- 权限：收回默认权限，再按需授权
-- ============================================================
revoke all on public.games, public.tag_groups, public.tags, public.game_tags, public.official_accounts,
  public.game_featured, public.game_reviews, public.activities
  from anon, authenticated;

alter table public.games             enable row level security;
alter table public.tag_groups        enable row level security;
alter table public.tags              enable row level security;
alter table public.game_tags         enable row level security;
alter table public.official_accounts enable row level security;
alter table public.game_featured     enable row level security;
alter table public.game_reviews      enable row level security;
alter table public.activities        enable row level security;

-- 游戏：上架和下架的任何人可看（下架的只读、不进列表，由查询条件控制）；草稿和删除的只有管理员可看
grant select (id, slug, name, summary, description, icon_media_id, cover_media_id, banner_media_ids,
              screenshot_media_ids, developer, publisher, version_info, android_url, ios_url, register_url,
              player_center_url, status, release_at, rating_sum, rating_count, weighted_score, post_count,
              created_at, updated_at)
  on public.games to anon, authenticated;
create policy games_read on public.games for select to anon, authenticated
  using (status in ('published', 'unpublished') or private.is_admin());

grant select on public.tag_groups, public.tags to anon, authenticated;
create policy tag_groups_read on public.tag_groups for select to anon, authenticated
  using (is_active or private.is_admin());
create policy tags_read on public.tags for select to anon, authenticated
  using (is_active or private.is_admin());

grant select on public.game_tags to anon, authenticated;
create policy game_tags_read on public.game_tags for select to anon, authenticated using (true);

grant select on public.official_accounts to anon, authenticated;
create policy official_accounts_read on public.official_accounts for select to anon, authenticated using (true);

grant select (game_id, sort, starts_at, ends_at) on public.game_featured to anon, authenticated;
create policy game_featured_read on public.game_featured for select to anon, authenticated
  using (((starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())) or private.is_admin());

-- 评价：未删除的任何人可看；本人和管理员还能看到已删除的（含删除原因）
grant select (id, game_id, user_id, rating, content, created_at, updated_at, deleted_at, delete_reason)
  on public.game_reviews to anon, authenticated;
create policy game_reviews_read on public.game_reviews for select to anon, authenticated
  using (deleted_at is null or user_id = auth.uid() or private.is_admin());

grant select (id, title, subtitle, cover_media_id, body, game_id, link_url, starts_at, ends_at, is_visible,
              sort, created_at, updated_at, deleted_at)
  on public.activities to anon, authenticated;
create policy activities_read on public.activities for select to anon, authenticated
  using ((is_visible and deleted_at is null
          and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
         or private.is_admin());

-- ============================================================
-- 内部函数
-- ============================================================

-- 把后台上传的图片标记为“已使用”（用途必须对得上、未删除）。传 null 或空数组什么也不做
create function private.bind_admin_media(p_ids uuid[], p_purpose text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then return; end if;
  update public.media m set bound_at = coalesce(m.bound_at, now())
   where m.id = any (p_ids) and m.purpose = p_purpose and m.deleted_at is null;
  get diagnostics v_n = row_count;
  if v_n <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception '图片无效或用途不对' using errcode = '22023';
  end if;
end;
$$;

-- 文本字段：去掉首尾空格，空字符串变成 null（用于网址）
create function private.nz(p text) returns text
language sql immutable set search_path = ''
as $$ select nullif(btrim(p), '') $$;

-- 把 p_data（jsonb）里的字段写进游戏；只改 p_data 里出现的字段
create function private.apply_game_fields(p_id bigint, p_data jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_imgs uuid[];
  v_tags bigint[];
begin
  if p_data ? 'icon_media_id' or p_data ? 'cover_media_id' or p_data ? 'banner_media_ids' or p_data ? 'screenshot_media_ids' then
    v_imgs := array_remove(array[
      nullif(p_data ->> 'icon_media_id', '')::uuid, nullif(p_data ->> 'cover_media_id', '')::uuid], null)
      || coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p_data -> 'banner_media_ids', '[]')) x), '{}')
      || coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p_data -> 'screenshot_media_ids', '[]')) x), '{}');
    perform private.bind_admin_media(v_imgs, 'game');
  end if;

  update public.games g set
    slug        = case when p_data ? 'slug' then lower(btrim(p_data ->> 'slug')) else g.slug end,
    name        = case when p_data ? 'name' then btrim(p_data ->> 'name') else g.name end,
    summary     = case when p_data ? 'summary' then btrim(coalesce(p_data ->> 'summary', '')) else g.summary end,
    description = case when p_data ? 'description' then coalesce(p_data ->> 'description', '') else g.description end,
    developer   = case when p_data ? 'developer' then btrim(coalesce(p_data ->> 'developer', '')) else g.developer end,
    publisher   = case when p_data ? 'publisher' then btrim(coalesce(p_data ->> 'publisher', '')) else g.publisher end,
    version_info = case when p_data ? 'version_info' then btrim(coalesce(p_data ->> 'version_info', '')) else g.version_info end,
    android_url = case when p_data ? 'android_url' then private.nz(p_data ->> 'android_url') else g.android_url end,
    ios_url     = case when p_data ? 'ios_url' then private.nz(p_data ->> 'ios_url') else g.ios_url end,
    register_url = case when p_data ? 'register_url' then private.nz(p_data ->> 'register_url') else g.register_url end,
    player_center_url = case when p_data ? 'player_center_url' then private.nz(p_data ->> 'player_center_url') else g.player_center_url end,
    release_at  = case when p_data ? 'release_at' then nullif(p_data ->> 'release_at', '')::timestamptz else g.release_at end,
    icon_media_id = case when p_data ? 'icon_media_id' then nullif(p_data ->> 'icon_media_id', '')::uuid else g.icon_media_id end,
    cover_media_id = case when p_data ? 'cover_media_id' then nullif(p_data ->> 'cover_media_id', '')::uuid else g.cover_media_id end,
    banner_media_ids = case when p_data ? 'banner_media_ids'
      then coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(p_data -> 'banner_media_ids') x), '{}')
      else g.banner_media_ids end,
    screenshot_media_ids = case when p_data ? 'screenshot_media_ids'
      then coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(p_data -> 'screenshot_media_ids') x), '{}')
      else g.screenshot_media_ids end,
    updated_at  = now()
  where g.id = p_id;

  if p_data ? 'tag_ids' then
    v_tags := coalesce((select array_agg(distinct x::bigint) from jsonb_array_elements_text(p_data -> 'tag_ids') x), '{}');
    if exists (select 1 from unnest(v_tags) t where not exists (select 1 from public.tags where id = t)) then
      raise exception '标签不存在' using errcode = '22023';
    end if;
    delete from public.game_tags where game_id = p_id and tag_id <> all (v_tags);
    insert into public.game_tags (game_id, tag_id) select p_id, t from unnest(v_tags) t on conflict do nothing;
  end if;
exception
  when unique_violation then raise exception '网址英文名已被其他游戏使用' using errcode = '23505';
  when check_violation then raise exception '游戏资料不符合要求：%', sqlerrm using errcode = '23514';
end;
$$;

-- 根据有效评价重新计算一款游戏的评分总和与条数
create function private.refresh_game_rating(p_game bigint) returns void
language sql security definer set search_path = ''
as $$
  update public.games g set
    rating_sum   = coalesce(r.s, 0),
    rating_count = coalesce(r.c, 0)
  from (select sum(rating)::int s, count(*)::int c from public.game_reviews
         where game_id = p_game and deleted_at is null) r
  where g.id = p_game;
$$;

-- 重新计算玩家的评价数
create function private.refresh_review_count(p_user uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.profiles set review_count =
    (select count(*) from public.game_reviews where user_id = p_user and deleted_at is null)
  where id = p_user;
$$;

-- 定时任务用：重算游戏库「综合排序」加权分（Q15）
-- 加权分 = (C × 全站平均分 + 本游戏分数总和) ÷ (C + 本游戏评价数)，C = 10；评价少时向全站平均靠拢
create function private.recompute_game_scores() returns void
language sql security definer set search_path = ''
as $$
  with avg_all as (
    select coalesce(sum(rating_sum)::numeric / nullif(sum(rating_count), 0), 0) m
      from public.games where status = 'published'
  )
  update public.games g set weighted_score = round((10 * a.m + g.rating_sum) / (10 + g.rating_count), 3)
    from avg_all a
   where g.status in ('published', 'unpublished')
     and g.weighted_score is distinct from round((10 * a.m + g.rating_sum) / (10 + g.rating_count), 3);
$$;

-- ============================================================
-- 后台函数（需管理员 + 两步验证）
-- ============================================================

-- 新建游戏（草稿），同时建「游戏名 + 运营组」官方账号。返回游戏 id
create function public.admin_create_game(p_data jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_id bigint; v_name text := btrim(p_data ->> 'name');
begin
  if coalesce(v_name, '') = '' then raise exception '请填写游戏名' using errcode = '22023'; end if;
  if coalesce(btrim(p_data ->> 'slug'), '') = '' then raise exception '请填写网址英文名' using errcode = '22023'; end if;
  begin
    insert into public.games (slug, name, created_by)
    values (lower(btrim(p_data ->> 'slug')), v_name, v_admin)
    returning id into v_id;
  exception
    when unique_violation then raise exception '网址英文名已被其他游戏使用' using errcode = '23505';
    when check_violation then raise exception '游戏名或网址英文名不符合要求' using errcode = '23514';
  end;
  perform private.apply_game_fields(v_id, p_data - 'slug' - 'name');
  insert into public.official_accounts (game_id, name, avatar_media_id)
  select v_id, left(v_name, 40) || '运营组', g.icon_media_id from public.games g where g.id = v_id;
  perform private.log_admin_action('game.create', 'game', v_id::text, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

-- 修改游戏资料（只改 p_data 里有的字段；tag_ids 为整组替换）
create function public.admin_update_game(p_id bigint, p_data jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_status text;
begin
  select status into v_status from public.games where id = p_id for update;
  if v_status is null or v_status = 'deleted' then raise exception '游戏不存在' using errcode = 'P0002'; end if;
  perform private.apply_game_fields(p_id, p_data);
  perform private.log_admin_action('game.update', 'game', p_id::text,
    jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p_data) k)));
end;
$$;

-- 上架 / 下架 / 退回草稿 / 删除。第一次上架时如果没填上架时间，用现在
create function public.admin_set_game_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_old text;
begin
  if p_status not in ('draft', 'published', 'unpublished', 'deleted') then
    raise exception '状态不正确' using errcode = '22023';
  end if;
  select status into v_old from public.games where id = p_id for update;
  if v_old is null or v_old = 'deleted' then raise exception '游戏不存在' using errcode = 'P0002'; end if;
  begin
    update public.games set status = p_status, updated_at = now(),
      release_at = case when p_status = 'published' then coalesce(release_at, now()) else release_at end
    where id = p_id;
  exception when check_violation then
    raise exception '上架前请先上传图标和封面' using errcode = '23514';
  end;
  if p_status = 'deleted' then delete from public.game_featured where game_id = p_id; end if;
  perform private.log_admin_action('game.status', 'game', p_id::text,
    jsonb_build_object('from', v_old, 'to', p_status));
end;
$$;

-- 修改官方账号名字和头像
create function public.admin_update_official_account(p_game_id bigint, p_name text, p_avatar_media_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  if p_avatar_media_id is not null then perform private.bind_admin_media(array[p_avatar_media_id], 'game'); end if;
  update public.official_accounts set name = btrim(p_name),
    avatar_media_id = coalesce(p_avatar_media_id, avatar_media_id)
  where game_id = p_game_id;
  if not found then raise exception '官方账号不存在' using errcode = 'P0002'; end if;
  perform private.log_admin_action('official_account.update', 'game', p_game_id::text, jsonb_build_object('name', p_name));
end;
$$;

-- 新建或修改标签组（p_id 为空表示新建），返回 id
create function public.admin_save_tag_group(p_id bigint, p_name text, p_sort integer default 0, p_is_active boolean default true)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_id bigint;
begin
  if p_id is null then
    insert into public.tag_groups (name, sort, is_active) values (btrim(p_name), coalesce(p_sort, 0), coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.tag_groups set name = btrim(p_name), sort = coalesce(p_sort, sort), is_active = coalesce(p_is_active, is_active)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception '标签组不存在' using errcode = 'P0002'; end if;
  end if;
  perform private.log_admin_action('tag_group.save', 'tag_group', v_id::text, jsonb_build_object('name', p_name, 'is_active', p_is_active));
  return v_id;
exception when unique_violation then raise exception '已有同名标签组' using errcode = '23505';
end;
$$;

-- 新建或修改标签（p_id 为空表示新建），返回 id。不删除标签，停用即可（已挂的游戏保留）
create function public.admin_save_tag(p_id bigint, p_group_id bigint, p_name text, p_sort integer default 0, p_is_active boolean default true)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_id bigint;
begin
  if p_id is null then
    insert into public.tags (group_id, name, sort, is_active) values (p_group_id, btrim(p_name), coalesce(p_sort, 0), coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.tags set group_id = coalesce(p_group_id, group_id), name = btrim(p_name),
      sort = coalesce(p_sort, sort), is_active = coalesce(p_is_active, is_active)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception '标签不存在' using errcode = 'P0002'; end if;
  end if;
  perform private.log_admin_action('tag.save', 'tag', v_id::text, jsonb_build_object('name', p_name, 'is_active', p_is_active));
  return v_id;
exception
  when unique_violation then raise exception '这个标签组里已有同名标签' using errcode = '23505';
  when foreign_key_violation then raise exception '标签组不存在' using errcode = 'P0002';
end;
$$;

-- 设为推荐（已推荐则修改排序和时间段）
create function public.admin_set_featured(p_game_id bigint, p_sort integer default 0,
                                          p_starts_at timestamptz default null, p_ends_at timestamptz default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  if not exists (select 1 from public.games where id = p_game_id and status = 'published') then
    raise exception '只能推荐已上架的游戏' using errcode = '22023';
  end if;
  insert into public.game_featured (game_id, sort, starts_at, ends_at, created_by)
  values (p_game_id, coalesce(p_sort, 0), p_starts_at, p_ends_at, v_admin)
  on conflict (game_id) do update set sort = excluded.sort, starts_at = excluded.starts_at, ends_at = excluded.ends_at;
  perform private.log_admin_action('game.feature', 'game', p_game_id::text, jsonb_build_object('sort', p_sort));
end;
$$;

create function public.admin_remove_featured(p_game_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  delete from public.game_featured where game_id = p_game_id;
  perform private.log_admin_action('game.unfeature', 'game', p_game_id::text);
end;
$$;

-- 新建或修改活动（p_id 为空表示新建），返回 id
create function public.admin_save_activity(p_id bigint, p_data jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_id bigint; v_cover uuid := nullif(p_data ->> 'cover_media_id', '')::uuid;
begin
  if v_cover is not null then perform private.bind_admin_media(array[v_cover], 'activity'); end if;
  if p_id is null then
    insert into public.activities (title, subtitle, cover_media_id, body, game_id, link_url, starts_at, ends_at, is_visible, sort, created_by)
    values (btrim(p_data ->> 'title'), btrim(coalesce(p_data ->> 'subtitle', '')), v_cover, coalesce(p_data -> 'body', '{}'),
            nullif(p_data ->> 'game_id', '')::bigint, private.nz(p_data ->> 'link_url'),
            nullif(p_data ->> 'starts_at', '')::timestamptz, nullif(p_data ->> 'ends_at', '')::timestamptz,
            coalesce((p_data ->> 'is_visible')::boolean, false), coalesce((p_data ->> 'sort')::int, 0), v_admin)
    returning id into v_id;
  else
    update public.activities a set
      title = btrim(p_data ->> 'title'), subtitle = btrim(coalesce(p_data ->> 'subtitle', '')), cover_media_id = v_cover,
      body = coalesce(p_data -> 'body', '{}'), game_id = nullif(p_data ->> 'game_id', '')::bigint,
      link_url = private.nz(p_data ->> 'link_url'),
      starts_at = nullif(p_data ->> 'starts_at', '')::timestamptz, ends_at = nullif(p_data ->> 'ends_at', '')::timestamptz,
      is_visible = coalesce((p_data ->> 'is_visible')::boolean, false), sort = coalesce((p_data ->> 'sort')::int, 0),
      updated_at = now()
    where a.id = p_id and a.deleted_at is null returning a.id into v_id;
    if v_id is null then raise exception '活动不存在' using errcode = 'P0002'; end if;
  end if;
  perform private.log_admin_action('activity.save', 'activity', v_id::text, jsonb_build_object('title', p_data ->> 'title'));
  return v_id;
exception when check_violation then raise exception '活动资料不符合要求：%', sqlerrm using errcode = '23514';
end;
$$;

create function public.admin_delete_activity(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  update public.activities set deleted_at = now(), is_visible = false where id = p_id and deleted_at is null;
  if not found then raise exception '活动不存在' using errcode = 'P0002'; end if;
  perform private.log_admin_action('activity.delete', 'activity', p_id::text);
end;
$$;

-- 后台删除评价（软删除，写原因）
create function public.admin_delete_review(p_review_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_r public.game_reviews;
begin
  update public.game_reviews set deleted_at = now(), deleted_by = v_admin, delete_reason = left(btrim(p_reason), 200)
   where id = p_review_id and deleted_at is null
  returning * into v_r;
  if v_r.id is null then raise exception '评价不存在或已删除' using errcode = 'P0002'; end if;
  perform private.refresh_game_rating(v_r.game_id);
  perform private.refresh_review_count(v_r.user_id);
  perform private.log_admin_action('review.delete', 'review', p_review_id::text,
    jsonb_build_object('game_id', v_r.game_id, 'user_id', v_r.user_id, 'reason', p_reason));
end;
$$;

-- ============================================================
-- 玩家函数
-- ============================================================

-- 发表或修改自己对一款游戏的评价（可以只打分）。返回评价 id
create function public.submit_review(p_game_id bigint, p_rating smallint, p_content text default '') returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_id bigint;
begin
  if private.is_muted(v_uid) then raise exception '你已被禁言，暂时不能评价' using errcode = '42501'; end if;
  if not exists (select 1 from public.games where id = p_game_id and status = 'published') then
    raise exception '这款游戏现在不能评价' using errcode = '22023';
  end if;
  select id into v_id from public.game_reviews
   where game_id = p_game_id and user_id = v_uid and deleted_at is null for update;
  if v_id is null then
    insert into public.game_reviews (game_id, user_id, rating, content)
    values (p_game_id, v_uid, p_rating, btrim(coalesce(p_content, '')))
    returning id into v_id;
  else
    update public.game_reviews set rating = p_rating, content = btrim(coalesce(p_content, '')), updated_at = now()
     where id = v_id;
  end if;
  perform private.refresh_game_rating(p_game_id);
  perform private.refresh_review_count(v_uid);
  return v_id;
exception
  when check_violation then raise exception '评分要在 0–10 分之间，文字不超过 1000 字' using errcode = '23514';
  when unique_violation then raise exception '你已经评价过这款游戏' using errcode = '23505';
end;
$$;

-- 删除自己的评价（删除后可以重新评价，Q22）
create function public.delete_my_review(p_review_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_game bigint;
begin
  if v_uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  update public.game_reviews set deleted_at = now(), deleted_by = v_uid
   where id = p_review_id and user_id = v_uid and deleted_at is null
  returning game_id into v_game;
  if v_game is null then raise exception '评价不存在或已删除' using errcode = 'P0002'; end if;
  perform private.refresh_game_rating(v_game);
  perform private.refresh_review_count(v_uid);
end;
$$;

-- ============================================================
-- 函数执行权限
-- ============================================================
revoke execute on function private.bind_admin_media(uuid[], text), private.nz(text),
  private.apply_game_fields(bigint, jsonb), private.refresh_game_rating(bigint),
  private.refresh_review_count(uuid), private.recompute_game_scores()
  from public, anon, authenticated;

revoke execute on function public.admin_create_game(jsonb), public.admin_update_game(bigint, jsonb),
  public.admin_set_game_status(bigint, text), public.admin_update_official_account(bigint, text, uuid),
  public.admin_save_tag_group(bigint, text, integer, boolean),
  public.admin_save_tag(bigint, bigint, text, integer, boolean),
  public.admin_set_featured(bigint, integer, timestamptz, timestamptz), public.admin_remove_featured(bigint),
  public.admin_save_activity(bigint, jsonb), public.admin_delete_activity(bigint),
  public.admin_delete_review(bigint, text),
  public.submit_review(bigint, smallint, text), public.delete_my_review(bigint)
  from public, anon;

grant execute on function public.admin_create_game(jsonb), public.admin_update_game(bigint, jsonb),
  public.admin_set_game_status(bigint, text), public.admin_update_official_account(bigint, text, uuid),
  public.admin_save_tag_group(bigint, text, integer, boolean),
  public.admin_save_tag(bigint, bigint, text, integer, boolean),
  public.admin_set_featured(bigint, integer, timestamptz, timestamptz), public.admin_remove_featured(bigint),
  public.admin_save_activity(bigint, jsonb), public.admin_delete_activity(bigint),
  public.admin_delete_review(bigint, text),
  public.submit_review(bigint, smallint, text), public.delete_my_review(bigint)
  to authenticated;

-- 每小时重算游戏加权分
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('recompute-game-scores', '7 * * * *', 'select private.recompute_game_scores()');
  end if;
end;
$$;
