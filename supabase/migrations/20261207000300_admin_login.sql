-- 管理后台登录用：登录后（两步验证之前）判断“我是不是管理员”。
-- private.is_admin() 要求已完成两步验证（aal2），刚输完密码时还是 aal1，
-- 所以这里只看 admin_users 里有没有本人、是否被停用，只能查自己。
create function public.am_i_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = auth.uid() and a.disabled_at is null
  );
$$;

revoke execute on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;
