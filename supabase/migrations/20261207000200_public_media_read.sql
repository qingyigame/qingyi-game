-- 公开桶里已经用上的图片（头像、帖子图、游戏图），任何人都可以查到它的文件路径，用来拼出图片地址。
-- 私有桶（聊天、客服、举报）和还没用上的图片不受影响。
grant select (id, object_key, purpose) on public.media to anon;
create policy media_read_public on public.media for select to anon, authenticated
  using (bucket = 'public' and bound_at is not null and deleted_at is null);

-- 本人资料里不公开的字段（目前只有上次改昵称时间，用于提示「X 天后才能再改」）
create function public.get_my_profile_meta()
returns table (nickname_changed_at timestamptz, deletion_requested_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.nickname_changed_at, p.deletion_requested_at from public.profiles p where p.id = auth.uid();
$$;
revoke execute on function public.get_my_profile_meta() from public, anon;
grant execute on function public.get_my_profile_meta() to authenticated;
