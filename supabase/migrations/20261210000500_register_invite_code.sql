-- 注册邀请码（2026-12-10 站长要求，首个是星途天城）：有些游戏注册必须填邀请码。
-- 填了邀请码的游戏，玩家点「注册」先弹窗提醒并一键复制，再去注册。

alter table public.games add column register_invite_code text
  check (register_invite_code ~ '^\S+$' and char_length(register_invite_code) <= 50);
grant select (register_invite_code) on public.games to anon, authenticated;

-- 和游戏专属页迁移里的同名函数一样，只多了 register_invite_code 一行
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
    register_invite_code = case when p_data ? 'register_invite_code' then private.nz(btrim(p_data ->> 'register_invite_code')) else g.register_invite_code end,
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
