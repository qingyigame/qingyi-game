-- 游戏专属页（2026-12-07 设计）：PC 下载链接、按钮点击记录与后台统计。

-- ============================================================
-- PC 下载链接
-- ============================================================
alter table public.games add column pc_url text check (pc_url ~ '^https?://' and char_length(pc_url) <= 500);
grant select (pc_url) on public.games to anon, authenticated;

-- 和第 2 批的同名函数一样，只多了 pc_url 一行
create or replace function private.apply_game_fields(p_id bigint, p_data jsonb) returns void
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
    pc_url      = case when p_data ? 'pc_url' then private.nz(p_data ->> 'pc_url') else g.pc_url end,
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
revoke execute on function private.apply_game_fields(bigint, jsonb) from public, anon, authenticated;

-- ============================================================
-- 按钮点击记录：每次点击一行，不记 IP、不记用户、不去重
-- ============================================================
create table public.game_link_clicks (
  id         bigint generated always as identity primary key,
  game_id    bigint not null references public.games (id),
  button     text not null check (button in ('android', 'ios', 'pc', 'register', 'player_center')),
  device     text not null check (device in ('mobile', 'desktop')),
  created_at timestamptz not null default now()
);
create index game_link_clicks_game_idx on public.game_link_clicks (game_id, created_at);
alter table public.game_link_clicks enable row level security;
-- 前台不能直接读写，只能通过下面的函数；后台通过统计函数读
revoke all on public.game_link_clicks from anon, authenticated;

-- 前台记一次点击：只接受已上架的游戏；按钮和设备由表的检查约束把关
create function public.record_game_click(p_game_id bigint, p_button text, p_device text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.games where id = p_game_id and status = 'published') then
    raise exception '游戏不存在或未上架' using errcode = 'P0002';
  end if;
  insert into public.game_link_clicks (game_id, button, device) values (p_game_id, p_button, p_device);
end;
$$;

-- 后台：这款游戏每个按钮的总点击数和最近 7 天点击数（没点过的按钮不返回）
create function public.admin_game_click_stats(p_game_id bigint)
returns table (button text, total bigint, last_7d bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select c.button, count(*), count(*) filter (where c.created_at > now() - interval '7 days')
      from public.game_link_clicks c
     where c.game_id = p_game_id
     group by c.button;
end;
$$;

revoke execute on function public.record_game_click(bigint, text, text) from public;
grant execute on function public.record_game_click(bigint, text, text) to anon, authenticated;
revoke execute on function public.admin_game_click_stats(bigint) from public, anon;
grant execute on function public.admin_game_click_stats(bigint) to authenticated;
