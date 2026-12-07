-- 第 4 批：社交关系与通知（9 张表）
-- 设计稿：「青衣游戏 详细数据库设计 v1」第 4 节（2026-12-07 用户确认）
-- 规则：互相关注 = 好友；接受好友验证 = 双方自动互关（Q5）；拉黑取消双向关注并解除好友，解除拉黑不恢复（Q1）；
-- 拉黑后对方不能评论 / 回复我的帖子和评论（Q13）；好友验证三档（Q2）；点赞收藏通知聚合（Q23）。

-- ============================================================
-- 表
-- ============================================================

create table public.follows (
  id                   bigint generated always as identity primary key,
  follower_id          uuid not null references public.profiles (id),
  followee_user_id     uuid references public.profiles (id),
  followee_official_id bigint references public.official_accounts (id),
  created_at           timestamptz not null default now(),
  constraint follows_one_target check ((followee_user_id is null) <> (followee_official_id is null)),
  constraint follows_not_self check (followee_user_id is distinct from follower_id)
);
create unique index follows_user_key on public.follows (follower_id, followee_user_id) where followee_user_id is not null;
create unique index follows_official_key on public.follows (follower_id, followee_official_id) where followee_official_id is not null;
create index follows_follower_idx on public.follows (follower_id, created_at desc, id desc);
create index follows_followee_idx on public.follows (followee_user_id, created_at desc, id desc) where followee_user_id is not null;

create table public.friendships (
  user_low_id  uuid not null references public.profiles (id),
  user_high_id uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  primary key (user_low_id, user_high_id),
  check (user_low_id < user_high_id)
);
create index friendships_high_idx on public.friendships (user_high_id);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id),
  blocked_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.friend_requests (
  id           bigint generated always as identity primary key,
  from_user_id uuid not null references public.profiles (id),
  to_user_id   uuid not null references public.profiles (id),
  message      text not null default '' check (char_length(message) <= 100),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  expires_at   timestamptz not null default now() + interval '7 days',
  check (from_user_id <> to_user_id)
);
create unique index friend_requests_one_pending on public.friend_requests (from_user_id, to_user_id) where status = 'pending';
create index friend_requests_to_idx on public.friend_requests (to_user_id, status, created_at desc);

-- 互动通知：回复、@、点赞、收藏、好友验证、通过验证、新粉丝
create table public.interaction_notifications (
  id              bigint generated always as identity primary key,
  recipient_id    uuid not null references public.profiles (id),
  kind            text not null check (kind in ('reply', 'mention', 'like', 'favorite', 'friend_request', 'friend_accepted', 'new_follower')),
  object_type     text not null check (object_type in ('post', 'comment', 'friend_request', 'user')),
  object_id       bigint not null default 0,
  actor_count     integer not null default 1 check (actor_count >= 1),
  latest_actor_id uuid references public.profiles (id),
  preview         text not null default '' check (char_length(preview) <= 100),
  is_read         boolean not null default false,
  updated_at      timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
-- 点赞、收藏、新粉丝按对象聚合成一条
create unique index interaction_notifications_agg on public.interaction_notifications (recipient_id, kind, object_type, object_id)
  where kind in ('like', 'favorite', 'new_follower');
create index interaction_notifications_inbox on public.interaction_notifications (recipient_id, is_read, updated_at desc);
create index interaction_notifications_list on public.interaction_notifications (recipient_id, updated_at desc, id desc);

create table public.interaction_notification_actors (
  notification_id bigint not null references public.interaction_notifications (id) on delete cascade,
  actor_id        uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  primary key (notification_id, actor_id)
);

-- 系统通知：全站通知只存一条
create table public.system_notifications (
  id           bigint generated always as identity primary key,
  title        text not null check (char_length(btrim(title)) between 1 and 40),
  body         text not null default '' check (char_length(body) <= 2000),
  media_id     uuid references public.media (id),
  audience     text not null check (audience in ('all', 'users')),
  publish_at   timestamptz not null default now(),
  published_at timestamptz,
  revoked_at   timestamptz,
  created_by   uuid not null references public.admin_users (user_id),
  created_at   timestamptz not null default now()
);
create index system_notifications_publish_idx on public.system_notifications (publish_at desc, id desc) where revoked_at is null;

create table public.system_notification_targets (
  notification_id bigint not null references public.system_notifications (id),
  user_id         uuid not null references public.profiles (id),
  primary key (notification_id, user_id)
);
create index system_notification_targets_user_idx on public.system_notification_targets (user_id);

create table public.system_notification_reads (
  notification_id bigint not null references public.system_notifications (id),
  user_id         uuid not null references public.profiles (id),
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- ============================================================
-- 权限：写入只走函数；本人能看自己的关系和通知
-- ============================================================
revoke all on public.follows, public.friendships, public.blocks, public.friend_requests,
  public.interaction_notifications, public.interaction_notification_actors,
  public.system_notifications, public.system_notification_targets, public.system_notification_reads
  from anon, authenticated;

alter table public.follows                         enable row level security;
alter table public.friendships                     enable row level security;
alter table public.blocks                          enable row level security;
alter table public.friend_requests                 enable row level security;
alter table public.interaction_notifications       enable row level security;
alter table public.interaction_notification_actors enable row level security;
alter table public.system_notifications            enable row level security;
alter table public.system_notification_targets     enable row level security;
alter table public.system_notification_reads       enable row level security;

-- 关注 / 粉丝列表公开
grant select on public.follows to anon, authenticated;
create policy follows_read on public.follows for select to anon, authenticated using (true);
-- 好友、拉黑、好友验证、通知：只有本人（管理员可查）
grant select on public.friendships, public.blocks, public.friend_requests, public.interaction_notifications,
  public.interaction_notification_actors, public.system_notification_reads to authenticated;
create policy friendships_read on public.friendships for select to authenticated
  using (auth.uid() in (user_low_id, user_high_id) or private.is_admin());
create policy blocks_read on public.blocks for select to authenticated using (blocker_id = auth.uid() or private.is_admin());
create policy friend_requests_read on public.friend_requests for select to authenticated
  using (auth.uid() in (from_user_id, to_user_id) or private.is_admin());
create policy interaction_notifications_read on public.interaction_notifications for select to authenticated
  using (recipient_id = auth.uid());
create policy interaction_notification_actors_read on public.interaction_notification_actors for select to authenticated
  using (exists (select 1 from public.interaction_notifications n where n.id = notification_id and n.recipient_id = auth.uid()));
create policy system_notification_reads_read on public.system_notification_reads for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
grant select on public.system_notifications, public.system_notification_targets to authenticated;
create policy system_notifications_admin on public.system_notifications for select to authenticated using (private.is_admin());
create policy system_notification_targets_admin on public.system_notification_targets for select to authenticated using (private.is_admin());

-- ============================================================
-- 触发器：好友与计数
-- ============================================================
create function private.on_follow_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare r public.follows;
begin
  r := case when tg_op = 'INSERT' then new else old end;
  if r.followee_official_id is not null then
    update public.official_accounts set follower_count = greatest(follower_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
     where id = r.followee_official_id;
    return null;
  end if;
  update public.profiles set following_count = greatest(following_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
   where id = r.follower_id;
  update public.profiles set follower_count = greatest(follower_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
   where id = r.followee_user_id;
  if tg_op = 'INSERT' then
    if exists (select 1 from public.follows f where f.follower_id = r.followee_user_id and f.followee_user_id = r.follower_id) then
      insert into public.friendships (user_low_id, user_high_id)
      values (least(r.follower_id, r.followee_user_id), greatest(r.follower_id, r.followee_user_id))
      on conflict do nothing;
    end if;
  else
    delete from public.friendships
     where user_low_id = least(r.follower_id, r.followee_user_id) and user_high_id = greatest(r.follower_id, r.followee_user_id);
  end if;
  return null;
end;
$$;
create trigger follows_change after insert or delete on public.follows
  for each row execute function private.on_follow_change();

create function private.on_friendship_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare d integer := case when tg_op = 'INSERT' then 1 else -1 end; r public.friendships;
begin
  r := case when tg_op = 'INSERT' then new else old end;
  update public.profiles set friend_count = greatest(friend_count + d, 0) where id in (r.user_low_id, r.user_high_id);
  return null;
end;
$$;
create trigger friendships_count after insert or delete on public.friendships
  for each row execute function private.on_friendship_change();

-- ============================================================
-- 内部函数
-- ============================================================

-- 两人之间是否有任何一方拉黑
create function private.blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

-- p_owner 是否拉黑了 p_actor
create function private.has_blocked(p_owner uuid, p_actor uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.blocks where blocker_id = p_owner and blocked_id = p_actor);
$$;

-- 写一条互动通知。自己不通知自己；收件人拉黑了对方不通知；按收件人的通知开关过滤
create function private.notify(p_recipient uuid, p_actor uuid, p_kind text, p_object_type text, p_object_id bigint,
                               p_preview text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_id bigint; v_new boolean; s public.user_settings;
begin
  if p_recipient is null or p_recipient = p_actor then return; end if;
  if p_actor is not null and private.has_blocked(p_recipient, p_actor) then return; end if;
  select * into s from public.user_settings where user_id = p_recipient;
  if (p_kind in ('reply', 'mention') and s.notify_reply is false)
     or (p_kind in ('like', 'favorite') and s.notify_like is false)
     or (p_kind in ('friend_request', 'friend_accepted', 'new_follower') and s.notify_friend is false) then
    return;
  end if;
  if exists (select 1 from public.profiles where id = p_recipient and deleted_at is not null) then return; end if;

  if p_kind in ('like', 'favorite', 'new_follower') then
    insert into public.interaction_notifications (recipient_id, kind, object_type, object_id, latest_actor_id, preview)
    values (p_recipient, p_kind, p_object_type, p_object_id, p_actor, left(coalesce(p_preview, ''), 100))
    on conflict (recipient_id, kind, object_type, object_id) where kind in ('like', 'favorite', 'new_follower') do nothing
    returning id into v_id;
    v_new := v_id is not null;
    if not v_new then
      select id into v_id from public.interaction_notifications
       where recipient_id = p_recipient and kind = p_kind and object_type = p_object_type and object_id = p_object_id;
    end if;
    insert into public.interaction_notification_actors (notification_id, actor_id) values (v_id, p_actor)
    on conflict do nothing;
    -- 同一个人取消再点，不重复计数，也不再提醒
    if found and not v_new then
      update public.interaction_notifications
         set actor_count = actor_count + 1, latest_actor_id = p_actor, is_read = false, updated_at = now(),
             preview = left(coalesce(p_preview, ''), 100)
       where id = v_id;
    end if;
  else
    insert into public.interaction_notifications (recipient_id, kind, object_type, object_id, latest_actor_id, preview)
    values (p_recipient, p_kind, p_object_type, p_object_id, p_actor, left(coalesce(p_preview, ''), 100))
    returning id into v_id;
    if p_actor is not null then
      insert into public.interaction_notification_actors (notification_id, actor_id) values (v_id, p_actor);
    end if;
  end if;
end;
$$;

-- ============================================================
-- 论坛事件 → 通知
-- ============================================================
create function private.notify_on_comment() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_to uuid;
begin
  if new.author_user_id is null and new.official_account_id is null then return null; end if;
  if new.parent_id is null then
    select author_user_id into v_to from public.posts where id = new.post_id;
  else
    v_to := coalesce(new.reply_to_user_id, (select author_user_id from public.comments where id = new.parent_id));
  end if;
  -- 官方账号回复：没有玩家发起人，照样通知
  perform private.notify(v_to, new.author_user_id, 'reply', 'comment', new.id,
                         case when btrim(new.body) = '' then '[图片]' else new.body end);
  return null;
end;
$$;
create trigger comments_notify after insert on public.comments
  for each row execute function private.notify_on_comment();

create function private.notify_on_mention() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid; v_text text;
begin
  if new.source_type = 'post' then
    select author_user_id, title into v_actor, v_text from public.posts where id = new.source_id;
  else
    select author_user_id, body into v_actor, v_text from public.comments where id = new.source_id;
  end if;
  perform private.notify(new.mentioned_user_id, v_actor, 'mention', new.source_type, new.source_id, v_text);
  return null;
end;
$$;
create trigger content_mentions_notify after insert on public.content_mentions
  for each row execute function private.notify_on_mention();

create function private.notify_on_post_like() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_to uuid; v_title text;
begin
  select author_user_id, title into v_to, v_title from public.posts where id = new.post_id;
  perform private.notify(v_to, new.user_id, case when tg_table_name = 'post_favorites' then 'favorite' else 'like' end,
                         'post', new.post_id, v_title);
  return null;
end;
$$;
create trigger post_likes_notify after insert on public.post_likes
  for each row execute function private.notify_on_post_like();
create trigger post_favorites_notify after insert on public.post_favorites
  for each row execute function private.notify_on_post_like();

create function private.notify_on_comment_like() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_to uuid; v_body text;
begin
  select author_user_id, body into v_to, v_body from public.comments where id = new.comment_id;
  perform private.notify(v_to, new.user_id, 'like', 'comment', new.comment_id, v_body);
  return null;
end;
$$;
create trigger comment_likes_notify after insert on public.comment_likes
  for each row execute function private.notify_on_comment_like();

-- ============================================================
-- 论坛补上拉黑限制（Q13）：被帖子作者或被回复的人拉黑后不能评论 / 回复
-- ============================================================
create or replace function public.create_comment(p_post_id bigint, p_body text, p_parent_id bigint default null,
                                                 p_media_id uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_speaker();
  v_post public.posts;
  v_parent public.comments;
  v_root bigint;
  v_reply_to uuid;
  v_id bigint;
  v_mentions uuid[];
begin
  select * into v_post from public.posts where id = p_post_id;
  if v_post.id is null or v_post.deleted_at is not null then raise exception '帖子不存在或已删除' using errcode = 'P0002'; end if;
  perform private.require_writable_game(v_post.game_id);
  if v_post.author_user_id is not null and private.has_blocked(v_post.author_user_id, v_uid) then
    raise exception '对方已把你拉黑，不能评论' using errcode = '42501';
  end if;
  if (select count(*) from public.comments where author_user_id = v_uid and created_at > now() - interval '1 hour') >= 120 then
    raise exception '评论太频繁，请稍后再试' using errcode = 'P0001';
  end if;
  if p_parent_id is not null then
    select * into v_parent from public.comments where id = p_parent_id and post_id = p_post_id;
    if v_parent.id is null or v_parent.deleted_at is not null then raise exception '要回复的评论不存在' using errcode = 'P0002'; end if;
    if v_parent.author_user_id is not null and private.has_blocked(v_parent.author_user_id, v_uid) then
      raise exception '对方已把你拉黑，不能回复' using errcode = '42501';
    end if;
    v_root := coalesce(v_parent.parent_id, v_parent.id);
    if v_parent.depth = 2 then v_reply_to := v_parent.author_user_id; end if;
  end if;
  v_mentions := private.parse_mentions(p_body);
  if p_media_id is not null then perform private.bind_post_media(v_uid, array[p_media_id]); end if;
  insert into public.comments (post_id, parent_id, depth, reply_to_user_id, author_user_id, body, media_id)
  values (p_post_id, v_root, case when v_root is null then 1 else 2 end, v_reply_to, v_uid, btrim(coalesce(p_body, '')), p_media_id)
  returning id into v_id;
  perform private.save_mentions('comment', v_id, v_mentions, v_uid);
  return v_id;
exception
  when check_violation then raise exception '评论不能为空，且不超过 1000 字' using errcode = '23514';
end;
$$;

-- ============================================================
-- 前台：关注、好友、拉黑
-- ============================================================

-- 关注玩家（p_player_code）或官方账号（p_official_id）
create function public.follow(p_player_code text default null, p_official_id bigint default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_to uuid; v_new integer;
begin
  if p_official_id is not null then
    if not exists (select 1 from public.official_accounts where id = p_official_id) then
      raise exception '官方账号不存在' using errcode = 'P0002';
    end if;
    insert into public.follows (follower_id, followee_official_id) values (v_uid, p_official_id)
    on conflict (follower_id, followee_official_id) where followee_official_id is not null do nothing;
    return;
  end if;
  select id into v_to from public.profiles where player_code = p_player_code and deleted_at is null;
  if v_to is null then raise exception '玩家不存在' using errcode = 'P0002'; end if;
  if v_to = v_uid then raise exception '不能关注自己' using errcode = '22023'; end if;
  if private.blocked_between(v_uid, v_to) then raise exception '你们之间有拉黑，不能关注' using errcode = '42501'; end if;
  if (select count(*) from public.follows where follower_id = v_uid and created_at > now() - interval '1 day') >= 200 then
    raise exception '今天关注太多了' using errcode = 'P0001';
  end if;
  insert into public.follows (follower_id, followee_user_id) values (v_uid, v_to)
  on conflict (follower_id, followee_user_id) where followee_user_id is not null do nothing;
  get diagnostics v_new = row_count;
  if v_new > 0 then perform private.notify(v_to, v_uid, 'new_follower', 'user', 0, ''); end if;
end;
$$;

create function public.unfollow(p_player_code text default null, p_official_id bigint default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  if p_official_id is not null then
    delete from public.follows where follower_id = v_uid and followee_official_id = p_official_id;
  else
    delete from public.follows where follower_id = v_uid
       and followee_user_id = (select id from public.profiles where player_code = p_player_code);
  end if;
end;
$$;

-- 解除好友 = 双方互相取消关注
create function public.remove_friend(p_player_code text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_to uuid;
begin
  select id into v_to from public.profiles where player_code = p_player_code;
  delete from public.follows where (follower_id = v_uid and followee_user_id = v_to) or (follower_id = v_to and followee_user_id = v_uid);
end;
$$;

create function public.block_user(p_player_code text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_to uuid;
begin
  select id into v_to from public.profiles where player_code = p_player_code;
  if v_to is null then raise exception '玩家不存在' using errcode = 'P0002'; end if;
  if v_to = v_uid then raise exception '不能拉黑自己' using errcode = '22023'; end if;
  if (select count(*) from public.blocks where blocker_id = v_uid) >= 1000 then
    raise exception '拉黑名单最多 1000 人' using errcode = 'P0001';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_uid, v_to) on conflict do nothing;
  delete from public.follows where (follower_id = v_uid and followee_user_id = v_to) or (follower_id = v_to and followee_user_id = v_uid);
  update public.friend_requests set status = 'cancelled', responded_at = now()
   where status = 'pending' and ((from_user_id = v_uid and to_user_id = v_to) or (from_user_id = v_to and to_user_id = v_uid));
end;
$$;

create function public.unblock_user(p_player_code text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  delete from public.blocks where blocker_id = v_uid
     and blocked_id = (select id from public.profiles where player_code = p_player_code);
end;
$$;

-- 发好友验证（Q2 三档：所有人 / 仅我关注的人 / 不接收）
create function public.send_friend_request(p_player_code text, p_message text default '') returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); v_to uuid; v_policy text; v_id bigint;
begin
  select p.id, coalesce(s.dm_policy, 'everyone') into v_to, v_policy
    from public.profiles p left join public.user_settings s on s.user_id = p.id
   where p.player_code = p_player_code and p.deleted_at is null;
  if v_to is null then raise exception '玩家不存在' using errcode = 'P0002'; end if;
  if v_to = v_uid then raise exception '不能加自己为好友' using errcode = '22023'; end if;
  if private.blocked_between(v_uid, v_to) then raise exception '你们之间有拉黑，不能加好友' using errcode = '42501'; end if;
  if exists (select 1 from public.friendships where user_low_id = least(v_uid, v_to) and user_high_id = greatest(v_uid, v_to)) then
    raise exception '你们已经是好友了' using errcode = '22023';
  end if;
  if v_policy = 'nobody' then raise exception '对方不接收好友验证' using errcode = '42501'; end if;
  if v_policy = 'following_only' and not exists (select 1 from public.follows where follower_id = v_to and followee_user_id = v_uid) then
    raise exception '对方只接收他关注的人发来的验证' using errcode = '42501';
  end if;
  if exists (select 1 from public.friend_requests where from_user_id = v_uid and to_user_id = v_to
              and status = 'rejected' and responded_at > now() - interval '7 days') then
    raise exception '对方拒绝了你的验证，7 天后才能再发' using errcode = '42501';
  end if;
  if exists (select 1 from public.friend_requests where from_user_id = v_to and to_user_id = v_uid
              and status = 'pending' and expires_at > now()) then
    raise exception '对方已经向你发了好友验证，去「好友通知」里接受吧' using errcode = '22023';
  end if;
  if (select count(*) from public.friend_requests where from_user_id = v_uid and created_at > now() - interval '1 day') >= 30 then
    raise exception '今天发的好友验证太多了' using errcode = 'P0001';
  end if;
  -- 过期的旧验证先作废
  update public.friend_requests set status = 'expired'
   where from_user_id = v_uid and to_user_id = v_to and status = 'pending' and expires_at <= now();
  insert into public.friend_requests (from_user_id, to_user_id, message)
  values (v_uid, v_to, btrim(coalesce(p_message, '')))
  returning id into v_id;
  perform private.notify(v_to, v_uid, 'friend_request', 'friend_request', v_id, btrim(coalesce(p_message, '')));
  return v_id;
exception
  when unique_violation then raise exception '已经发过验证了，等对方处理' using errcode = '23505';
  when check_violation then raise exception '验证消息不能超过 100 字' using errcode = '23514';
end;
$$;

-- 处理好友验证：accept 接受（双方自动互关成为好友）/ reject 拒绝 / cancel 撤回自己发的
create function public.respond_friend_request(p_id bigint, p_action text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); r public.friend_requests;
begin
  select * into r from public.friend_requests where id = p_id for update;
  if r.id is null or r.status <> 'pending' then raise exception '这条验证已经处理过了' using errcode = 'P0002'; end if;
  if r.expires_at <= now() then
    update public.friend_requests set status = 'expired' where id = p_id;
    raise exception '这条验证已过期' using errcode = '22023';
  end if;
  case p_action
    when 'cancel' then
      if r.from_user_id <> v_uid then raise exception '只能撤回自己发的验证' using errcode = '42501'; end if;
      update public.friend_requests set status = 'cancelled', responded_at = now() where id = p_id;
    when 'reject' then
      if r.to_user_id <> v_uid then raise exception '这不是发给你的验证' using errcode = '42501'; end if;
      update public.friend_requests set status = 'rejected', responded_at = now() where id = p_id;
    when 'accept' then
      if r.to_user_id <> v_uid then raise exception '这不是发给你的验证' using errcode = '42501'; end if;
      if private.blocked_between(r.from_user_id, r.to_user_id) then raise exception '你们之间有拉黑' using errcode = '42501'; end if;
      update public.friend_requests set status = 'accepted', responded_at = now() where id = p_id;
      insert into public.follows (follower_id, followee_user_id) values (r.from_user_id, r.to_user_id), (r.to_user_id, r.from_user_id)
      on conflict (follower_id, followee_user_id) where followee_user_id is not null do nothing;
      perform private.notify(r.from_user_id, v_uid, 'friend_accepted', 'friend_request', p_id, '');
    else raise exception '未知的操作' using errcode = '22023';
  end case;
end;
$$;

-- 我和某位玩家的关系（个人主页用）
create function public.get_relation(p_player_code text)
returns table (i_follow boolean, follows_me boolean, is_friend boolean, i_blocked boolean, blocked_me boolean,
               request_id bigint, request_from_me boolean)
language sql stable security definer set search_path = ''
as $$
  with t as (select id from public.profiles where player_code = p_player_code), me as (select auth.uid() as id)
  select
    exists (select 1 from public.follows f, t, me where f.follower_id = me.id and f.followee_user_id = t.id),
    exists (select 1 from public.follows f, t, me where f.follower_id = t.id and f.followee_user_id = me.id),
    exists (select 1 from public.friendships x, t, me where x.user_low_id = least(t.id, me.id) and x.user_high_id = greatest(t.id, me.id)),
    exists (select 1 from public.blocks b, t, me where b.blocker_id = me.id and b.blocked_id = t.id),
    exists (select 1 from public.blocks b, t, me where b.blocker_id = t.id and b.blocked_id = me.id),
    (select r.id from public.friend_requests r, t, me where r.status = 'pending' and r.expires_at > now()
       and ((r.from_user_id = me.id and r.to_user_id = t.id) or (r.from_user_id = t.id and r.to_user_id = me.id)) limit 1),
    (select r.from_user_id = me.id from public.friend_requests r, t, me where r.status = 'pending' and r.expires_at > now()
       and ((r.from_user_id = me.id and r.to_user_id = t.id) or (r.from_user_id = t.id and r.to_user_id = me.id)) limit 1)
   where auth.uid() is not null;
$$;

-- 关系列表：following 关注 / followers 粉丝（公开）；friends 好友 / blocked 拉黑（只有本人）
create function public.list_relations(p_player_code text, p_kind text, p_after_at timestamptz default null,
                                      p_limit integer default 30)
returns table (player_code text, nickname text, bio text, avatar_key text, default_avatar smallint, at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare v_user uuid; v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  select id into v_user from public.profiles where profiles.player_code = p_player_code and deleted_at is null;
  if v_user is null then return; end if;
  if p_kind in ('friends', 'blocked') and v_user is distinct from auth.uid() then
    raise exception '只能看自己的好友和拉黑名单' using errcode = '42501';
  end if;
  return query
    select p.player_code, p.nickname, p.bio, m.object_key, p.default_avatar, x.at
      from (
        select f.followee_user_id as uid, f.created_at as at from public.follows f
         where p_kind = 'following' and f.follower_id = v_user and f.followee_user_id is not null
        union all
        select f.follower_id, f.created_at from public.follows f where p_kind = 'followers' and f.followee_user_id = v_user
        union all
        select case when fr.user_low_id = v_user then fr.user_high_id else fr.user_low_id end, fr.created_at
          from public.friendships fr where p_kind = 'friends' and v_user in (fr.user_low_id, fr.user_high_id)
        union all
        select b.blocked_id, b.created_at from public.blocks b where p_kind = 'blocked' and b.blocker_id = v_user
      ) x
      join public.profiles p on p.id = x.uid and p.deleted_at is null
      left join public.media m on m.id = p.avatar_media_id
     where p_after_at is null or x.at < p_after_at
     order by x.at desc
     limit v_limit;
end;
$$;

-- ============================================================
-- 前台：通知
-- ============================================================

-- p_group：reply 回复与@ / like 点赞收藏 / friend 好友通知
create function public.list_notifications(p_group text, p_after_at timestamptz default null, p_after_id bigint default null,
                                          p_limit integer default 30)
returns table (id bigint, kind text, object_type text, object_id bigint, post_id bigint, actor_count integer,
               actor jsonb, preview text, is_read boolean, updated_at timestamptz, request_status text)
language sql stable security definer set search_path = ''
as $$
  select n.id, n.kind, n.object_type, n.object_id,
         case n.object_type when 'post' then n.object_id
                            when 'comment' then (select c.post_id from public.comments c where c.id = n.object_id) end,
         n.actor_count,
         case when n.latest_actor_id is null and n.object_type = 'comment' then
                (select private.author_json(null, c.official_account_id) from public.comments c where c.id = n.object_id)
              else private.author_json(n.latest_actor_id, null) end,
         n.preview, n.is_read, n.updated_at,
         case when n.kind = 'friend_request' then
           (select case when r.status = 'pending' and r.expires_at <= now() then 'expired' else r.status end
              from public.friend_requests r where r.id = n.object_id) end
    from public.interaction_notifications n
   where n.recipient_id = auth.uid()
     and n.kind = any (case p_group when 'reply' then array['reply', 'mention']
                                    when 'like' then array['like', 'favorite']
                                    when 'friend' then array['friend_request', 'friend_accepted', 'new_follower'] end)
     and (p_after_at is null or (n.updated_at, n.id) < (p_after_at, p_after_id))
   order by n.updated_at desc, n.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

create function public.mark_notifications_read(p_group text) returns void
language sql security definer set search_path = ''
as $$
  update public.interaction_notifications set is_read = true
   where recipient_id = auth.uid() and not is_read
     and kind = any (case p_group when 'reply' then array['reply', 'mention']
                                  when 'like' then array['like', 'favorite']
                                  when 'friend' then array['friend_request', 'friend_accepted', 'new_follower'] end);
$$;

-- 我能看到的系统通知（已到发布时间、未撤回；全站通知只看注册之后发的）
create function private.my_system_notifications() returns setof public.system_notifications
language sql stable security definer set search_path = ''
as $$
  select s.* from public.system_notifications s
   where s.revoked_at is null and s.publish_at <= now()
     and ((s.audience = 'all' and s.publish_at >= (select p.created_at from public.profiles p where p.id = auth.uid()))
          or (s.audience = 'users' and exists (select 1 from public.system_notification_targets t
                                                where t.notification_id = s.id and t.user_id = auth.uid())));
$$;

create function public.list_system_notifications(p_after_at timestamptz default null, p_after_id bigint default null)
returns table (id bigint, title text, body text, image_key text, publish_at timestamptz, is_read boolean)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.title, s.body, m.object_key, s.publish_at,
         exists (select 1 from public.system_notification_reads r where r.notification_id = s.id and r.user_id = auth.uid())
    from private.my_system_notifications() s
    left join public.media m on m.id = s.media_id
   where p_after_at is null or (s.publish_at, s.id) < (p_after_at, p_after_id)
   order by s.publish_at desc, s.id desc
   limit 30;
$$;

create function public.mark_system_notifications_read() returns void
language sql security definer set search_path = ''
as $$
  insert into public.system_notification_reads (notification_id, user_id)
  select s.id, auth.uid() from private.my_system_notifications() s
  on conflict do nothing;
$$;

-- 四个入口的未读数
create function public.my_unread_counts()
returns table (reply integer, "like" integer, friend integer, system integer)
language sql stable security definer set search_path = ''
as $$
  select
    count(*) filter (where n.kind in ('reply', 'mention'))::integer,
    count(*) filter (where n.kind in ('like', 'favorite'))::integer,
    count(*) filter (where n.kind in ('friend_request', 'friend_accepted', 'new_follower'))::integer,
    (select count(*) from private.my_system_notifications() s
      where not exists (select 1 from public.system_notification_reads r where r.notification_id = s.id and r.user_id = auth.uid()))::integer
    from public.interaction_notifications n
   where n.recipient_id = auth.uid() and not n.is_read;
$$;

-- ============================================================
-- 后台：系统通知
-- ============================================================

-- p_player_codes 为空 = 全站；p_publish_at 为空 = 立即发布
create function public.admin_send_system_notification(p_title text, p_body text, p_player_codes text[] default null,
                                                      p_publish_at timestamptz default null, p_media_id uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_id bigint; v_n integer;
begin
  insert into public.system_notifications (title, body, media_id, audience, publish_at, published_at, created_by)
  values (btrim(p_title), btrim(coalesce(p_body, '')), p_media_id,
          case when cardinality(coalesce(p_player_codes, '{}')) = 0 then 'all' else 'users' end,
          coalesce(p_publish_at, now()), case when p_publish_at is null or p_publish_at <= now() then now() end, v_admin)
  returning id into v_id;
  if cardinality(coalesce(p_player_codes, '{}')) > 0 then
    insert into public.system_notification_targets (notification_id, user_id)
    select v_id, p.id from public.profiles p where p.player_code = any (p_player_codes);
    get diagnostics v_n = row_count;
    if v_n <> (select count(distinct c) from unnest(p_player_codes) c) then
      raise exception '有玩家 ID 不存在，请检查' using errcode = 'P0002';
    end if;
  end if;
  if p_media_id is not null then
    update public.media set bound_at = coalesce(bound_at, now()) where id = p_media_id and purpose = 'notification';
  end if;
  perform private.log_admin_action('notification.send', 'system_notification', v_id::text,
    jsonb_build_object('title', p_title, 'users', p_player_codes, 'publish_at', p_publish_at));
  return v_id;
exception
  when check_violation then raise exception '标题 1–40 字，正文不超过 2000 字' using errcode = '23514';
end;
$$;

create function public.admin_revoke_system_notification(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  update public.system_notifications set revoked_at = now() where id = p_id and revoked_at is null;
  if not found then raise exception '通知不存在或已撤回' using errcode = 'P0002'; end if;
  perform private.log_admin_action('notification.revoke', 'system_notification', p_id::text, '{}'::jsonb);
end;
$$;

-- ============================================================
-- 定时任务：定时通知到点、好友验证过期、清理旧通知（D6：已读 180 天）
-- ============================================================
create function private.social_housekeeping() returns void
language sql security definer set search_path = ''
as $$
  update public.system_notifications set published_at = now()
   where published_at is null and revoked_at is null and publish_at <= now();
  update public.friend_requests set status = 'expired' where status = 'pending' and expires_at <= now();
  delete from public.interaction_notifications where is_read and updated_at < now() - interval '180 days';
$$;

-- ============================================================
-- 函数执行权限
-- ============================================================
revoke execute on function private.on_follow_change(), private.on_friendship_change(), private.blocked_between(uuid, uuid),
  private.has_blocked(uuid, uuid), private.notify(uuid, uuid, text, text, bigint, text), private.notify_on_comment(),
  private.notify_on_mention(), private.notify_on_post_like(), private.notify_on_comment_like(),
  private.my_system_notifications(), private.social_housekeeping()
  from public, anon, authenticated;

revoke execute on function public.follow(text, bigint), public.unfollow(text, bigint), public.remove_friend(text),
  public.block_user(text), public.unblock_user(text), public.send_friend_request(text, text),
  public.respond_friend_request(bigint, text), public.get_relation(text),
  public.list_notifications(text, timestamptz, bigint, integer), public.mark_notifications_read(text),
  public.list_system_notifications(timestamptz, bigint), public.mark_system_notifications_read(), public.my_unread_counts(),
  public.admin_send_system_notification(text, text, text[], timestamptz, uuid), public.admin_revoke_system_notification(bigint)
  from public, anon;
grant execute on function public.follow(text, bigint), public.unfollow(text, bigint), public.remove_friend(text),
  public.block_user(text), public.unblock_user(text), public.send_friend_request(text, text),
  public.respond_friend_request(bigint, text), public.get_relation(text),
  public.list_notifications(text, timestamptz, bigint, integer), public.mark_notifications_read(text),
  public.list_system_notifications(timestamptz, bigint), public.mark_system_notifications_read(), public.my_unread_counts(),
  public.admin_send_system_notification(text, text, text[], timestamptz, uuid), public.admin_revoke_system_notification(bigint)
  to authenticated;
grant execute on function public.list_relations(text, text, timestamptz, integer) to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('social-housekeeping', '*/5 * * * *', 'select private.social_housekeeping()');
  end if;
end;
$$;
