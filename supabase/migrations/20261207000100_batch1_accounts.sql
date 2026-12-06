-- 第 1 批：用户与账号（9 张表）
-- 设计文档：青衣游戏 详细数据库设计 v1（2026-12-07 用户确认）
-- 原则：所有表开 RLS；浏览器和网站服务端不能直接改表，只能调用下面的函数；
--       公开读取只给白名单字段（用列级授权实现）。

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- ============================================================
-- 表
-- ============================================================

-- 管理员（初期只有 super_admin）
create table public.admin_users (
  user_id          uuid primary key references auth.users (id),
  role             text not null default 'super_admin' check (role in ('super_admin')),
  display_name     text not null check (char_length(display_name) between 1 and 30),
  is_support_agent boolean not null default true,
  disabled_at      timestamptz,
  created_at       timestamptz not null default now()
);

-- 图片登记：每个上传到 R2 的文件一行
create table public.media (
  id          uuid primary key default gen_random_uuid(),
  object_key  text not null unique check (char_length(object_key) <= 200),
  bucket      text not null check (bucket in ('public', 'private')),
  purpose     text not null check (purpose in ('avatar', 'post', 'chat', 'support', 'game', 'report', 'activity', 'notification')),
  mime        text not null check (mime in ('image/webp', 'image/jpeg', 'image/png', 'image/gif')),
  uploader_id uuid references auth.users (id),
  bytes       integer not null check (bytes > 0 and bytes <= 10485760),
  width       integer check (width > 0),
  height      integer check (height > 0),
  has_thumb   boolean not null default false,
  bound_at    timestamptz,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  -- 私密用途必须在私有桶，公开用途必须在公开桶
  constraint media_bucket_matches_purpose check (
    (purpose in ('chat', 'support', 'report') and bucket = 'private')
    or (purpose not in ('chat', 'support', 'report') and bucket = 'public')
  )
);
create index media_unbound_idx on public.media (created_at) where bound_at is null and deleted_at is null;
create index media_uploader_idx on public.media (uploader_id, created_at desc);

-- 玩家公开资料
create table public.profiles (
  id                  uuid primary key references auth.users (id),
  player_code         text not null unique check (player_code ~ '^QY[0-9]{6,8}$'),
  nickname            text not null check (char_length(nickname) between 2 and 16),
  nickname_normalized text not null generated always as (lower(regexp_replace(nickname, '\s', '', 'g'))) stored,
  nickname_changed_at timestamptz,
  avatar_media_id     uuid references public.media (id),
  default_avatar      smallint check (default_avatar between 1 and 20),
  bio                 text not null default '' check (char_length(bio) <= 60),
  level               integer not null default 1 check (level >= 1),
  exp_total           integer not null default 0 check (exp_total >= 0),
  points_balance      integer not null default 0 check (points_balance >= 0),
  equipped_frame_id   bigint,  -- 第 7 批加外键
  equipped_badge_id   bigint,  -- 第 7 批加外键
  follower_count      integer not null default 0 check (follower_count >= 0),
  following_count     integer not null default 0 check (following_count >= 0),
  friend_count        integer not null default 0 check (friend_count >= 0),
  post_count          integer not null default 0 check (post_count >= 0),
  review_count        integer not null default 0 check (review_count >= 0),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deletion_requested_at timestamptz,
  deleted_at          timestamptz,
  constraint profiles_has_avatar check (avatar_media_id is not null or default_avatar is not null),
  -- 保留词（Q6）：玩家昵称不能冒充官方
  constraint profiles_nickname_not_reserved check (
    nickname_normalized !~ '(官方|运营组|管理员|客服|admin|official)'
  )
);
create unique index profiles_nickname_normalized_key on public.profiles (nickname_normalized);

-- 个人设置与隐私资料（只有本人可见）
create table public.user_settings (
  user_id         uuid primary key references public.profiles (id),
  gender          text check (gender in ('male', 'female', 'other')),
  birthday        date check (birthday between date '1900-01-01' and date '2100-01-01'),
  location        text check (char_length(location) <= 30),
  gender_public   boolean not null default false,
  birthday_public boolean not null default false,
  location_public boolean not null default false,
  dm_policy       text not null default 'everyone' check (dm_policy in ('everyone', 'following_only', 'nobody')),
  notify_reply    boolean not null default true,
  notify_like     boolean not null default true,
  notify_friend   boolean not null default true,
  updated_at      timestamptz not null default now()
);

-- 当前禁言 / 封禁状态（永久封禁 banned_until = 'infinity'）
create table public.user_restrictions (
  user_id      uuid primary key references auth.users (id),
  muted_until  timestamptz,
  banned_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- 处罚记录（永久保留）
create table public.user_penalties (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id),
  type       text not null check (type in ('warning', 'content_removed', 'mute', 'temp_ban', 'perm_ban')),
  reason     text not null check (char_length(reason) between 1 and 500),
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz,
  report_id  bigint,  -- 第 3 批加外键
  admin_id   uuid not null references public.admin_users (user_id),
  revoked_at timestamptz,
  revoked_by uuid references public.admin_users (user_id),
  created_at timestamptz not null default now(),
  constraint user_penalties_ends check (
    (type in ('mute', 'temp_ban') and ends_at is not null and ends_at > starts_at)
    or (type not in ('mute', 'temp_ban') and ends_at is null)
  )
);
create index user_penalties_user_idx on public.user_penalties (user_id, created_at desc);

-- 后台操作日志（只增不改）
create table public.admin_audit_logs (
  id          bigint generated always as identity primary key,
  admin_id    uuid not null references public.admin_users (user_id),
  action      text not null,
  target_type text,
  target_id   text,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index admin_audit_logs_target_idx on public.admin_audit_logs (target_type, target_id);

-- 系统设置（键值）
create table public.site_settings (
  key        text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  value      jsonb not null,
  is_public  boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.admin_users (user_id)
);

-- 搜索历史（每人最多 20 条）
create table public.user_search_history (
  user_id     uuid not null references public.profiles (id),
  keyword     text not null check (char_length(keyword) between 1 and 30),
  searched_at timestamptz not null default now(),
  primary key (user_id, keyword)
);
create index user_search_history_recent_idx on public.user_search_history (user_id, searched_at desc);

-- ============================================================
-- 权限：先收回 Supabase 默认给的全部表权限，再按需授权
-- ============================================================
revoke all on public.admin_users, public.media, public.profiles, public.user_settings,
  public.user_restrictions, public.user_penalties, public.admin_audit_logs,
  public.site_settings, public.user_search_history
  from anon, authenticated;

alter table public.admin_users         enable row level security;
alter table public.media               enable row level security;
alter table public.profiles            enable row level security;
alter table public.user_settings       enable row level security;
alter table public.user_restrictions   enable row level security;
alter table public.user_penalties      enable row level security;
alter table public.admin_audit_logs    enable row level security;
alter table public.site_settings       enable row level security;
alter table public.user_search_history enable row level security;

-- ============================================================
-- 内部工具函数（private，接口调用不到）
-- ============================================================

-- 当前请求是否为「已完成 TOTP 的有效管理员」
create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from public.admin_users a
       where a.user_id = auth.uid() and a.disabled_at is null
     );
$$;

create function private.is_muted(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_restrictions r where r.user_id = p_user and r.muted_until > now());
$$;

create function private.is_banned(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_restrictions r where r.user_id = p_user and r.banned_until > now());
$$;

create function private.require_admin() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception '需要管理员权限（并完成两步验证）' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- 当前登录的普通玩家（已建资料、未封禁、未注销）
create function private.require_player() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v uuid := auth.uid();
begin
  if v is null then
    raise exception '请先登录' using errcode = '42501';
  end if;
  if private.is_banned(v) then
    raise exception '账号已被封禁' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v and p.deleted_at is null) then
    raise exception '请先完善资料' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

create function private.log_admin_action(p_action text, p_target_type text, p_target_id text, p_detail jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = ''
as $$
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, detail)
  values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_detail, '{}'::jsonb));
$$;

-- 日志禁止修改和删除
create function private.forbid_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception '此记录不允许修改或删除' using errcode = '42501';
end;
$$;
create trigger admin_audit_logs_append_only
  before update or delete on public.admin_audit_logs
  for each row execute function private.forbid_change();

-- 检查头像图片：本人上传、头像用途、未删除；并标记为已绑定
create function private.bind_avatar(p_user uuid, p_media uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.media m set bound_at = coalesce(m.bound_at, now())
  where m.id = p_media and m.uploader_id = p_user and m.purpose = 'avatar' and m.deleted_at is null;
  if not found then
    raise exception '头像图片无效' using errcode = '22023';
  end if;
end;
$$;

-- 根据仍有效的处罚重新计算当前禁言 / 封禁状态
create function private.refresh_restrictions(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_mute timestamptz; v_ban timestamptz;
begin
  select max(ends_at) into v_mute from public.user_penalties
   where user_id = p_user and type = 'mute' and revoked_at is null and ends_at > now();
  select case when bool_or(type = 'perm_ban') then 'infinity'::timestamptz else max(ends_at) end
    into v_ban from public.user_penalties
   where user_id = p_user and type in ('temp_ban', 'perm_ban') and revoked_at is null
     and (type = 'perm_ban' or ends_at > now());
  insert into public.user_restrictions (user_id, muted_until, banned_until, updated_at)
  values (p_user, v_mute, v_ban, now())
  on conflict (user_id) do update
    set muted_until = excluded.muted_until, banned_until = excluded.banned_until, updated_at = now();
end;
$$;

-- ============================================================
-- 读取策略
-- ============================================================

-- 公开资料：任何人可读白名单字段（列级授权）
grant select (id, player_code, nickname, avatar_media_id, default_avatar, bio, level,
              equipped_frame_id, equipped_badge_id, follower_count, following_count,
              friend_count, post_count, review_count, created_at, deleted_at)
  on public.profiles to anon, authenticated;
create policy profiles_read on public.profiles for select to anon, authenticated using (true);

grant select on public.user_settings to authenticated;
create policy user_settings_read_own on public.user_settings for select to authenticated
  using (user_id = auth.uid() or private.is_admin());

grant select on public.user_restrictions to authenticated;
create policy user_restrictions_read on public.user_restrictions for select to authenticated
  using (user_id = auth.uid() or private.is_admin());

grant select on public.user_penalties to authenticated;
create policy user_penalties_read on public.user_penalties for select to authenticated
  using (user_id = auth.uid() or private.is_admin());

grant select on public.admin_users to authenticated;
create policy admin_users_read on public.admin_users for select to authenticated
  using (private.is_admin());

grant select on public.admin_audit_logs to authenticated;
create policy admin_audit_logs_read on public.admin_audit_logs for select to authenticated
  using (private.is_admin());

grant select on public.media to authenticated;
create policy media_read on public.media for select to authenticated
  using (uploader_id = auth.uid() or private.is_admin());

grant select on public.site_settings to anon, authenticated;
create policy site_settings_read on public.site_settings for select to anon, authenticated
  using (is_public or private.is_admin());

grant select on public.user_search_history to authenticated;
create policy user_search_history_read on public.user_search_history for select to authenticated
  using (user_id = auth.uid());

-- ============================================================
-- 对外函数（public，网站调用）
-- ============================================================

-- 首次登录「完善资料」：建公开资料 + 个人设置
create function public.create_my_profile(p_nickname text, p_default_avatar smallint default null, p_avatar_media_id uuid default null)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_code text;
  v_row  public.profiles;
begin
  if v_uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  if exists (select 1 from public.admin_users where user_id = v_uid) then
    raise exception '管理员账号不能作为玩家使用' using errcode = '42501';
  end if;
  if private.is_banned(v_uid) then raise exception '账号已被封禁' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception '资料已存在' using errcode = '23505';
  end if;
  if p_avatar_media_id is null and p_default_avatar is null then
    raise exception '请选择头像' using errcode = '22023';
  end if;
  if p_avatar_media_id is not null then perform private.bind_avatar(v_uid, p_avatar_media_id); end if;

  -- 随机生成不重复的玩家编号 QY + 6 位数字
  loop
    v_code := 'QY' || lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');
    exit when not exists (select 1 from public.profiles where player_code = v_code);
  end loop;

  insert into public.profiles (id, player_code, nickname, default_avatar, avatar_media_id)
  values (v_uid, v_code, btrim(p_nickname), coalesce(p_default_avatar, 1), p_avatar_media_id)
  returning * into v_row;
  insert into public.user_settings (user_id) values (v_uid);
  return v_row;
exception
  when unique_violation then
    if sqlerrm like '%nickname%' then raise exception '昵称已被使用' using errcode = '23505'; end if;
    raise;
end;
$$;

-- 修改自己的公开资料；昵称 30 天只能改一次（Q6）。传 null 表示不改
create function public.update_my_profile(p_nickname text default null, p_bio text default null,
                                         p_avatar_media_id uuid default null, p_default_avatar smallint default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_p public.profiles;
begin
  select * into v_p from public.profiles where id = v_uid for update;
  if p_nickname is not null and btrim(p_nickname) <> v_p.nickname then
    if v_p.nickname_changed_at > now() - interval '30 days' then
      raise exception '昵称 30 天内只能修改一次' using errcode = 'P0001';
    end if;
    update public.profiles set nickname = btrim(p_nickname), nickname_changed_at = now() where id = v_uid;
  end if;
  if p_bio is not null then
    update public.profiles set bio = btrim(p_bio) where id = v_uid;
  end if;
  if p_avatar_media_id is not null then
    perform private.bind_avatar(v_uid, p_avatar_media_id);
    update public.profiles set avatar_media_id = p_avatar_media_id where id = v_uid;
  elsif p_default_avatar is not null then
    update public.profiles set default_avatar = p_default_avatar, avatar_media_id = null where id = v_uid;
  end if;
  update public.profiles set updated_at = now() where id = v_uid;
exception
  when unique_violation then raise exception '昵称已被使用' using errcode = '23505';
end;
$$;

-- 修改个人设置（整体覆盖）
create function public.update_my_settings(
  p_gender text, p_birthday date, p_location text,
  p_gender_public boolean, p_birthday_public boolean, p_location_public boolean,
  p_dm_policy text, p_notify_reply boolean, p_notify_like boolean, p_notify_friend boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  update public.user_settings set
    gender = p_gender, birthday = p_birthday, location = nullif(btrim(p_location), ''),
    gender_public = p_gender_public, birthday_public = p_birthday_public, location_public = p_location_public,
    dm_policy = p_dm_policy, notify_reply = p_notify_reply, notify_like = p_notify_like,
    notify_friend = p_notify_friend, updated_at = now()
  where user_id = v_uid;
end;
$$;

-- 查看某位玩家主页：公开字段 + 对方设为公开的性别 / 生日 / 所在地
create function public.get_profile(p_player_code text)
returns table (id uuid, player_code text, nickname text, avatar_media_id uuid, default_avatar smallint,
               bio text, level integer, follower_count integer, following_count integer, friend_count integer,
               post_count integer, review_count integer, created_at timestamptz, is_deleted boolean,
               gender text, birthday date, location text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.player_code,
         case when p.deleted_at is null then p.nickname else '已注销用户' end,
         case when p.deleted_at is null then p.avatar_media_id end,
         p.default_avatar,
         case when p.deleted_at is null then p.bio else '' end,
         p.level, p.follower_count, p.following_count, p.friend_count, p.post_count, p.review_count,
         p.created_at, p.deleted_at is not null,
         case when s.gender_public or s.user_id = auth.uid() then s.gender end,
         case when s.birthday_public or s.user_id = auth.uid() then s.birthday end,
         case when s.location_public or s.user_id = auth.uid() then s.location end
  from public.profiles p
  left join public.user_settings s on s.user_id = p.id and p.deleted_at is null
  where p.player_code = p_player_code;
$$;

-- 登记一次图片上传（网站服务端在签发上传链接前调用），返回图片 id
-- 大小上限与 packages/shared/src/uploads.ts 一致
create function public.register_upload(p_object_key text, p_purpose text, p_mime text, p_bytes integer,
                                       p_width integer default null, p_height integer default null,
                                       p_has_thumb boolean default false)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_max integer;
  v_id  uuid;
begin
  if v_uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  if private.is_banned(v_uid) then raise exception '账号已被封禁' using errcode = '42501'; end if;
  if p_purpose in ('game', 'activity', 'notification') and not private.is_admin() then
    raise exception '需要管理员权限' using errcode = '42501';
  end if;
  v_max := case p_purpose when 'avatar' then 1048576 when 'game' then 10485760 else 5242880 end;
  if p_bytes > v_max then raise exception '图片太大' using errcode = '22023'; end if;
  -- 防刷：每人每小时最多登记 60 张
  if (select count(*) from public.media where uploader_id = v_uid and created_at > now() - interval '1 hour') >= 60 then
    raise exception '上传太频繁，请稍后再试' using errcode = 'P0001';
  end if;
  insert into public.media (object_key, bucket, purpose, mime, uploader_id, bytes, width, height, has_thumb)
  values (p_object_key,
          case when p_purpose in ('chat', 'support', 'report') then 'private' else 'public' end,
          p_purpose, p_mime, v_uid, p_bytes, p_width, p_height, coalesce(p_has_thumb, false))
  returning id into v_id;
  return v_id;
end;
$$;

-- 记录一次搜索，只保留最近 20 条
create function public.record_search(p_keyword text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_kw text := left(btrim(p_keyword), 30);
begin
  if v_kw = '' then return; end if;
  insert into public.user_search_history (user_id, keyword) values (v_uid, v_kw)
  on conflict (user_id, keyword) do update set searched_at = now();
  delete from public.user_search_history h
   where h.user_id = v_uid
     and h.keyword not in (select keyword from public.user_search_history
                            where user_id = v_uid order by searched_at desc limit 20);
end;
$$;

create function public.clear_my_search_history() returns void
language sql security definer set search_path = ''
as $$
  delete from public.user_search_history where user_id = auth.uid();
$$;

-- 后台：处罚玩家（警告 / 删除内容 / 禁言 / 临时封禁 / 永久封禁）
create function public.admin_apply_penalty(p_user uuid, p_type text, p_reason text,
                                           p_ends_at timestamptz default null, p_report_id bigint default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_id bigint;
begin
  insert into public.user_penalties (user_id, type, reason, ends_at, report_id, admin_id)
  values (p_user, p_type, p_reason, p_ends_at, p_report_id, v_admin)
  returning id into v_id;
  perform private.refresh_restrictions(p_user);
  if p_type in ('temp_ban', 'perm_ban') then
    -- 立即踢下线；若数据库账号无权删会话，由网站服务端再调用 Auth 管理接口兜底
    begin
      delete from auth.sessions where user_id = p_user;
    exception when insufficient_privilege then
      raise notice '无权直接删除会话，需服务端调用 Auth 管理接口';
    end;
  end if;
  perform private.log_admin_action('user.penalty', 'user', p_user::text,
    jsonb_build_object('penalty_id', v_id, 'type', p_type, 'ends_at', p_ends_at));
  return v_id;
end;
$$;

-- 后台：提前解除处罚
create function public.admin_revoke_penalty(p_penalty_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_user uuid;
begin
  update public.user_penalties set revoked_at = now(), revoked_by = v_admin
   where id = p_penalty_id and revoked_at is null
  returning user_id into v_user;
  if v_user is null then raise exception '处罚不存在或已解除' using errcode = 'P0002'; end if;
  perform private.refresh_restrictions(v_user);
  perform private.log_admin_action('user.penalty_revoke', 'user', v_user::text,
    jsonb_build_object('penalty_id', p_penalty_id));
end;
$$;

-- 后台：修改系统设置
create function public.admin_set_setting(p_key text, p_value jsonb, p_is_public boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  insert into public.site_settings (key, value, is_public, updated_at, updated_by)
  values (p_key, p_value, p_is_public, now(), v_admin)
  on conflict (key) do update set value = excluded.value, is_public = excluded.is_public,
                                  updated_at = now(), updated_by = v_admin;
  perform private.log_admin_action('setting.update', 'site_setting', p_key, jsonb_build_object('value', p_value));
end;
$$;

-- 定时任务用：到期的禁言 / 封禁自动解除
create function private.expire_restrictions() returns void
language sql security definer set search_path = ''
as $$
  update public.user_restrictions set
    muted_until  = case when muted_until  <= now() then null else muted_until end,
    banned_until = case when banned_until <= now() then null else banned_until end,
    updated_at = now()
  where muted_until <= now() or banned_until <= now();
$$;

-- ============================================================
-- 函数执行权限：默认收回，再逐个授权
-- ============================================================
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;  -- RLS 策略里要用

revoke execute on function public.create_my_profile(text, smallint, uuid),
  public.update_my_profile(text, text, uuid, smallint),
  public.update_my_settings(text, date, text, boolean, boolean, boolean, text, boolean, boolean, boolean),
  public.get_profile(text),
  public.register_upload(text, text, text, integer, integer, integer, boolean),
  public.record_search(text), public.clear_my_search_history(),
  public.admin_apply_penalty(uuid, text, text, timestamptz, bigint),
  public.admin_revoke_penalty(bigint),
  public.admin_set_setting(text, jsonb, boolean)
  from public, anon;

grant execute on function public.get_profile(text) to anon, authenticated;
grant execute on function public.create_my_profile(text, smallint, uuid),
  public.update_my_profile(text, text, uuid, smallint),
  public.update_my_settings(text, date, text, boolean, boolean, boolean, text, boolean, boolean, boolean),
  public.register_upload(text, text, text, integer, integer, integer, boolean),
  public.record_search(text), public.clear_my_search_history(),
  public.admin_apply_penalty(uuid, text, text, timestamptz, bigint),
  public.admin_revoke_penalty(bigint),
  public.admin_set_setting(text, jsonb, boolean)
  to authenticated;

-- 每分钟解除到期的禁言 / 封禁（pg_cron 在 Supabase 后台 Integrations 里启用后生效）
do $$
begin
  begin
    create extension if not exists pg_cron with schema pg_catalog;
  exception when others then
    raise notice '本环境没有 pg_cron，跳过定时任务';
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('expire-restrictions', '* * * * *', 'select private.expire_restrictions()');
  end if;
end;
$$;
