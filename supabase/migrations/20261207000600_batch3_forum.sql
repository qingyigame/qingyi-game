-- 第 3 批：论坛与举报（9 张表）
-- 设计稿：「青衣游戏 详细数据库设计 v1」第 3 节（2026-12-07 用户确认）
-- 读取一律走数据库函数（已删除的内容要隐藏正文），表本身只有管理员能直接读。
-- 拉黑（Q13）和 @ 通知属于第 4 批，到时在 create_comment / 提及里补上。

-- ============================================================
-- 表
-- ============================================================

create table public.posts (
  id                  bigint generated always as identity primary key,
  game_id             bigint not null references public.games (id),
  author_user_id      uuid references public.profiles (id),
  official_account_id bigint references public.official_accounts (id),
  created_by_admin_id uuid references public.admin_users (user_id),
  category            text not null check (category in ('general', 'guide', 'announcement', 'event', 'code', 'help', 'recruit')),
  title               text not null check (char_length(btrim(title)) between 1 and 40),
  body                text not null default '' check (char_length(body) <= 10000),
  like_count          integer not null default 0 check (like_count >= 0),
  comment_count       integer not null default 0 check (comment_count >= 0),
  favorite_count      integer not null default 0 check (favorite_count >= 0),
  hot_score           numeric(12, 6) not null default 0,
  last_commented_at   timestamptz,
  edited_at           timestamptz,
  client_key          uuid,  -- 幂等键：同一人连点两次只发一条
  created_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  deleted_by          uuid references auth.users (id),
  delete_reason       text check (char_length(delete_reason) <= 200),
  constraint posts_one_author check ((author_user_id is null) <> (official_account_id is null)),
  constraint posts_official_has_admin check (official_account_id is null or created_by_admin_id is not null),
  constraint posts_announcement_official check (category <> 'announcement' or official_account_id is not null)
);
create unique index posts_client_key on public.posts (author_user_id, client_key) where client_key is not null;
create index posts_game_new_idx      on public.posts (game_id, created_at desc, id desc) where deleted_at is null;
create index posts_game_hot_idx      on public.posts (game_id, hot_score desc, id desc) where deleted_at is null;
create index posts_game_comments_idx on public.posts (game_id, comment_count desc, id desc) where deleted_at is null;
create index posts_game_likes_idx    on public.posts (game_id, like_count desc, id desc) where deleted_at is null;
create index posts_hot_idx           on public.posts (hot_score desc, id desc) where deleted_at is null;
create index posts_new_idx           on public.posts (created_at desc, id desc) where deleted_at is null;
create index posts_author_idx        on public.posts (author_user_id, created_at desc) where author_user_id is not null;

-- 帖子图片：sort 0–8，数据库保证每帖最多 9 张
create table public.post_media (
  post_id  bigint not null references public.posts (id),
  sort     smallint not null check (sort between 0 and 8),
  media_id uuid not null references public.media (id),
  primary key (post_id, sort)
);

-- 评论与回复（最多两级）
create table public.comments (
  id                  bigint generated always as identity primary key,
  post_id             bigint not null references public.posts (id),
  parent_id           bigint,
  depth               smallint not null check (depth in (1, 2)),
  reply_to_user_id    uuid references public.profiles (id),
  author_user_id      uuid references public.profiles (id),
  official_account_id bigint references public.official_accounts (id),
  created_by_admin_id uuid references public.admin_users (user_id),
  body                text not null default '' check (char_length(body) <= 1000),
  media_id            uuid references public.media (id),
  like_count          integer not null default 0 check (like_count >= 0),
  reply_count         integer not null default 0 check (reply_count >= 0),
  created_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  deleted_by          uuid references auth.users (id),
  delete_reason       text check (char_length(delete_reason) <= 200),
  unique (id, post_id),
  -- 回复必须和父评论在同一个帖子
  foreign key (parent_id, post_id) references public.comments (id, post_id),
  constraint comments_depth check ((parent_id is null and depth = 1) or (parent_id is not null and depth = 2)),
  constraint comments_one_author check ((author_user_id is null) <> (official_account_id is null)),
  constraint comments_official_has_admin check (official_account_id is null or created_by_admin_id is not null),
  constraint comments_not_empty check (btrim(body) <> '' or media_id is not null)
);
create index comments_floor_idx  on public.comments (post_id, depth, created_at, id);
create index comments_reply_idx  on public.comments (parent_id, created_at, id) where parent_id is not null;
create index comments_author_idx on public.comments (author_user_id, created_at desc) where author_user_id is not null;

create table public.post_likes (
  user_id    uuid not null references public.profiles (id),
  post_id    bigint not null references public.posts (id),
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index post_likes_user_idx on public.post_likes (user_id, created_at desc);

create table public.comment_likes (
  user_id    uuid not null references public.profiles (id),
  comment_id bigint not null references public.comments (id),
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id)
);
create index comment_likes_user_idx on public.comment_likes (user_id, created_at desc);

create table public.post_favorites (
  user_id    uuid not null references public.profiles (id),
  post_id    bigint not null references public.posts (id),
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index post_favorites_user_idx on public.post_favorites (user_id, created_at desc);

-- @提及（通知在第 4 批）
create table public.content_mentions (
  id                bigint generated always as identity primary key,
  source_type       text not null check (source_type in ('post', 'comment')),
  source_id         bigint not null,
  mentioned_user_id uuid not null references public.profiles (id),
  created_at        timestamptz not null default now(),
  unique (source_type, source_id, mentioned_user_id)
);
create index content_mentions_user_idx on public.content_mentions (mentioned_user_id, created_at desc);

-- 举报
create table public.reports (
  id                 bigint generated always as identity primary key,
  reporter_id        uuid not null references public.profiles (id),
  target_type        text not null check (target_type in ('post', 'comment', 'user', 'direct_message', 'group_message', 'group_member')),
  target_id          text not null check (char_length(target_id) <= 64),
  target_snapshot    jsonb not null default '{}'::jsonb,
  reason             text not null check (reason in ('spam', 'abuse', 'porn', 'illegal', 'fraud', 'cheat', 'other')),
  detail             text not null default '' check (char_length(detail) <= 500),
  evidence_media_ids uuid[] not null default '{}' check (cardinality(evidence_media_ids) <= 3),
  status             text not null default 'pending' check (status in ('pending', 'processing', 'resolved', 'rejected')),
  handled_by         uuid references public.admin_users (user_id),
  handled_at         timestamptz,
  admin_note         text check (char_length(admin_note) <= 500),
  created_at         timestamptz not null default now()
);
create unique index reports_one_open on public.reports (reporter_id, target_type, target_id) where status in ('pending', 'processing');
create index reports_status_idx on public.reports (status, created_at);
create index reports_target_idx on public.reports (target_type, target_id);

-- 举报处理记录（只增不改）
create table public.report_actions (
  id         bigint generated always as identity primary key,
  report_id  bigint not null references public.reports (id),
  admin_id   uuid not null references public.admin_users (user_id),
  action     text not null check (action in ('note', 'remove_content', 'penalty', 'reject', 'resolve', 'processing')),
  penalty_id bigint references public.user_penalties (id),
  note       text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index report_actions_report_idx on public.report_actions (report_id, created_at);
create trigger report_actions_append_only
  before update or delete on public.report_actions
  for each row execute function private.forbid_change();

-- ============================================================
-- 计数触发器
-- ============================================================
create function private.count_post_like() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then update public.posts set like_count = like_count + 1 where id = new.post_id;
  else update public.posts set like_count = greatest(like_count - 1, 0) where id = old.post_id; end if;
  return null;
end;
$$;
create trigger post_likes_count after insert or delete on public.post_likes
  for each row execute function private.count_post_like();

create function private.count_post_favorite() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then update public.posts set favorite_count = favorite_count + 1 where id = new.post_id;
  else update public.posts set favorite_count = greatest(favorite_count - 1, 0) where id = old.post_id; end if;
  return null;
end;
$$;
create trigger post_favorites_count after insert or delete on public.post_favorites
  for each row execute function private.count_post_favorite();

create function private.count_comment_like() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then update public.comments set like_count = like_count + 1 where id = new.comment_id;
  else update public.comments set like_count = greatest(like_count - 1, 0) where id = old.comment_id; end if;
  return null;
end;
$$;
create trigger comment_likes_count after insert or delete on public.comment_likes
  for each row execute function private.count_comment_like();

-- 评论数：新增评论 +1；删除评论（软删除）-1
create function private.count_comment() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.posts set comment_count = comment_count + 1, last_commented_at = new.created_at where id = new.post_id;
    if new.parent_id is not null then
      update public.comments set reply_count = reply_count + 1 where id = new.parent_id;
    end if;
  elsif old.deleted_at is null and new.deleted_at is not null then
    update public.posts set comment_count = greatest(comment_count - 1, 0) where id = new.post_id;
    if new.parent_id is not null then
      update public.comments set reply_count = greatest(reply_count - 1, 0) where id = new.parent_id;
    end if;
  end if;
  return null;
end;
$$;
create trigger comments_count after insert or update of deleted_at on public.comments
  for each row execute function private.count_comment();

-- 发帖数
create function private.count_user_post() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.author_user_id is not null then
    update public.profiles set post_count = post_count + 1 where id = new.author_user_id;
  elsif tg_op = 'UPDATE' and old.deleted_at is null and new.deleted_at is not null and new.author_user_id is not null then
    update public.profiles set post_count = greatest(post_count - 1, 0) where id = new.author_user_id;
  end if;
  if tg_op = 'INSERT' then
    update public.games set post_count = post_count + 1 where id = new.game_id;
  elsif old.deleted_at is null and new.deleted_at is not null then
    update public.games set post_count = greatest(post_count - 1, 0) where id = new.game_id;
  end if;
  return null;
end;
$$;
create trigger posts_count after insert or update of deleted_at on public.posts
  for each row execute function private.count_user_post();

-- ============================================================
-- 权限：表只给管理员直接读；前台读取走下面的函数
-- ============================================================
revoke all on public.posts, public.post_media, public.comments, public.post_likes, public.comment_likes,
  public.post_favorites, public.content_mentions, public.reports, public.report_actions
  from anon, authenticated;

alter table public.posts            enable row level security;
alter table public.post_media       enable row level security;
alter table public.comments         enable row level security;
alter table public.post_likes       enable row level security;
alter table public.comment_likes    enable row level security;
alter table public.post_favorites   enable row level security;
alter table public.content_mentions enable row level security;
alter table public.reports          enable row level security;
alter table public.report_actions   enable row level security;

grant select on public.posts, public.post_media, public.comments, public.report_actions to authenticated;
create policy posts_admin_read on public.posts for select to authenticated using (private.is_admin());
create policy post_media_admin_read on public.post_media for select to authenticated using (private.is_admin());
create policy comments_admin_read on public.comments for select to authenticated using (private.is_admin());
create policy report_actions_admin_read on public.report_actions for select to authenticated using (private.is_admin());

-- 本人能看自己的点赞、收藏、被 @ 记录和举报
grant select on public.post_likes, public.comment_likes, public.post_favorites, public.content_mentions, public.reports
  to authenticated;
create policy post_likes_own on public.post_likes for select to authenticated using (user_id = auth.uid());
create policy comment_likes_own on public.comment_likes for select to authenticated using (user_id = auth.uid());
create policy post_favorites_own on public.post_favorites for select to authenticated using (user_id = auth.uid());
create policy content_mentions_own on public.content_mentions for select to authenticated
  using (mentioned_user_id = auth.uid() or private.is_admin());
create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or private.is_admin());

-- ============================================================
-- 内部函数
-- ============================================================

-- 发言前检查：已登录玩家、未被禁言
create function private.require_speaker() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v uuid := private.require_player();
begin
  if private.is_muted(v) then raise exception '你已被禁言，暂时不能发言' using errcode = '42501'; end if;
  return v;
end;
$$;

-- 游戏论坛是否可写（只有上架的游戏）
create function private.require_writable_game(p_game bigint) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.games where id = p_game and status = 'published') then
    raise exception '这款游戏的论坛现在只能浏览' using errcode = '22023';
  end if;
end;
$$;

-- 绑定帖子 / 评论图片：本人上传、用途 post、未删除
create function private.bind_post_media(p_user uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then return; end if;
  update public.media m set bound_at = coalesce(m.bound_at, now())
   where m.id = any (p_ids) and m.purpose = 'post' and m.deleted_at is null
     and (m.uploader_id = p_user or private.is_admin());
  get diagnostics v_n = row_count;
  if v_n <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception '图片无效' using errcode = '22023';
  end if;
end;
$$;

-- 从正文里找 @昵称，最多 5 人（Q11）；返回被 @ 的玩家 id
create function private.parse_mentions(p_text text) returns uuid[]
language plpgsql stable security definer set search_path = ''
as $$
declare v_ids uuid[];
begin
  select coalesce(array_agg(distinct p.id), '{}') into v_ids
    from regexp_matches(coalesce(p_text, ''), '@([^\s@，。,.!！?？:：]{2,16})', 'g') m
    join public.profiles p on p.nickname_normalized = lower(m[1]) and p.deleted_at is null;
  if cardinality(v_ids) > 5 then raise exception '每次最多 @ 5 人' using errcode = '22023'; end if;
  return v_ids;
end;
$$;

create function private.save_mentions(p_type text, p_id bigint, p_ids uuid[], p_author uuid) returns void
language sql security definer set search_path = ''
as $$
  insert into public.content_mentions (source_type, source_id, mentioned_user_id)
  select p_type, p_id, x from unnest(p_ids) x where x is distinct from p_author
  on conflict do nothing;
$$;

-- 作者显示信息（玩家或官方账号）
create function private.author_json(p_user uuid, p_official bigint) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case
    when p_official is not null then (
      select jsonb_build_object('type', 'official', 'name', o.name, 'avatar_key', m.object_key)
        from public.official_accounts o left join public.media m on m.id = o.avatar_media_id
       where o.id = p_official)
    else (
      select jsonb_build_object('type', 'user', 'id', p.id,
        'name', case when p.deleted_at is null then p.nickname else '已注销用户' end,
        'player_code', p.player_code,
        'avatar_key', case when p.deleted_at is null then m.object_key end,
        'default_avatar', p.default_avatar)
        from public.profiles p left join public.media m on m.id = p.avatar_media_id
       where p.id = p_user)
  end;
$$;

-- 定时任务：重算最近 7 天帖子的热度（点赞 + 2×评论，按时间衰减，Q15）
create function private.recompute_hot_scores() returns void
language sql security definer set search_path = ''
as $$
  update public.posts set hot_score = round(
      ((like_count + 2 * comment_count + favorite_count + 1)::numeric
        / power(extract(epoch from now() - created_at) / 3600 + 2, 1.5))::numeric, 6)
   where deleted_at is null and created_at > now() - interval '7 days';
$$;

-- ============================================================
-- 前台读取函数
-- ============================================================

-- 帖子列表。p_game_id 为空 = 全站综合（只含上架游戏）；指定游戏时下架游戏也能看（只读）
-- p_sort：hot 综合推荐 / new 最新发布 / comments 最多评论 / likes 最多点赞
create function public.list_posts(
  p_game_id bigint default null, p_sort text default 'hot', p_category text default null,
  p_after_value text default null, p_after_id bigint default null, p_limit integer default 20)
returns table (
  id bigint, game_id bigint, game_name text, game_slug text, game_icon_key text,
  category text, title text, excerpt text, image_keys text[], author jsonb,
  like_count integer, comment_count integer, created_at timestamptz, edited_at timestamptz, sort_value text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_key text;
begin
  v_key := case p_sort
    when 'hot' then 'p.hot_score' when 'new' then 'p.created_at'
    when 'comments' then 'p.comment_count' when 'likes' then 'p.like_count' end;
  if v_key is null then raise exception '未知的排序方式' using errcode = '22023'; end if;
  return query execute format($q$
    select p.id, g.id, g.name, g.slug, gi.object_key, p.category, p.title,
           left(btrim(regexp_replace(p.body, '\[图[1-9]\]|\s+', ' ', 'g')), 120),
           array(select m.object_key from public.post_media pm join public.media m on m.id = pm.media_id
                  where pm.post_id = p.id order by pm.sort limit 3),
           private.author_json(p.author_user_id, p.official_account_id),
           p.like_count, p.comment_count, p.created_at, p.edited_at, (%1$s)::text
      from public.posts p
      join public.games g on g.id = p.game_id
      left join public.media gi on gi.id = g.icon_media_id
     where p.deleted_at is null
       and (case when $1 is null then g.status = 'published' else g.id = $1 and g.status in ('published', 'unpublished') end)
       and ($2 is null or p.category = $2)
       and ($3 is null or (%1$s, p.id) < ($3::%2$s, $4))
     order by %1$s desc, p.id desc
     limit $5 $q$,
    v_key, case p_sort when 'new' then 'timestamptz' when 'hot' then 'numeric' else 'integer' end)
  using p_game_id, p_category, p_after_value, p_after_id, v_limit;
end;
$$;

-- 帖子详情。已删除的帖子只给标题和删除状态
create function public.get_post(p_id bigint)
returns table (
  id bigint, game_id bigint, game_name text, game_slug text, game_icon_key text, game_status text,
  category text, title text, body text, image_keys text[], media_ids uuid[], author jsonb,
  like_count integer, comment_count integer, favorite_count integer,
  created_at timestamptz, edited_at timestamptz, is_deleted boolean,
  liked boolean, favorited boolean, is_mine boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, g.id, g.name, g.slug, gi.object_key, g.status, p.category, p.title,
         case when p.deleted_at is null then p.body else '' end,
         case when p.deleted_at is null then array(
           select m.object_key from public.post_media pm join public.media m on m.id = pm.media_id
            where pm.post_id = p.id order by pm.sort) else '{}' end,
         case when p.deleted_at is null then array(
           select pm.media_id from public.post_media pm where pm.post_id = p.id order by pm.sort) else '{}' end,
         private.author_json(p.author_user_id, p.official_account_id),
         p.like_count, p.comment_count, p.favorite_count, p.created_at, p.edited_at, p.deleted_at is not null,
         exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
         exists (select 1 from public.post_favorites f where f.post_id = p.id and f.user_id = auth.uid()),
         p.author_user_id is not distinct from auth.uid() and auth.uid() is not null
    from public.posts p
    join public.games g on g.id = p.game_id
    left join public.media gi on gi.id = g.icon_media_id
   where p.id = p_id and (g.status in ('published', 'unpublished') or private.is_admin());
$$;

-- 一级评论（按时间正序，游标分页），每条带最多 20 条回复
create function public.list_comments(p_post_id bigint, p_after_at timestamptz default null,
                                     p_after_id bigint default null, p_limit integer default 20)
returns table (
  id bigint, body text, image_key text, author jsonb, like_count integer, reply_count integer,
  created_at timestamptz, is_deleted boolean, liked boolean, is_mine boolean, replies jsonb)
language sql stable security definer set search_path = ''
as $$
  select c.id,
         case when c.deleted_at is null then c.body else '' end,
         case when c.deleted_at is null then m.object_key end,
         private.author_json(c.author_user_id, c.official_account_id),
         c.like_count, c.reply_count, c.created_at, c.deleted_at is not null,
         exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = auth.uid()),
         c.author_user_id is not distinct from auth.uid() and auth.uid() is not null,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', r.id,
                    'body', case when r.deleted_at is null then r.body else '' end,
                    'image_key', case when r.deleted_at is null then rm.object_key end,
                    'author', private.author_json(r.author_user_id, r.official_account_id),
                    'reply_to', (select case when rp.deleted_at is null then rp.nickname else '已注销用户' end
                                   from public.profiles rp where rp.id = r.reply_to_user_id),
                    'like_count', r.like_count, 'created_at', r.created_at, 'is_deleted', r.deleted_at is not null,
                    'liked', exists (select 1 from public.comment_likes l where l.comment_id = r.id and l.user_id = auth.uid()),
                    'is_mine', r.author_user_id is not distinct from auth.uid() and auth.uid() is not null)
                  order by r.created_at, r.id)
             from (select * from public.comments r0 where r0.parent_id = c.id order by r0.created_at, r0.id limit 20) r
             left join public.media rm on rm.id = r.media_id), '[]'::jsonb)
    from public.comments c
    join public.posts p on p.id = c.post_id
    join public.games g on g.id = p.game_id
    left join public.media m on m.id = c.media_id
   where c.post_id = p_post_id and c.depth = 1
     and (g.status in ('published', 'unpublished') or private.is_admin())
     -- 已删除且没有回复的评论不显示
     and (c.deleted_at is null or c.reply_count > 0)
     and (p_after_at is null or (c.created_at, c.id) > (p_after_at, p_after_id))
   order by c.created_at, c.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ============================================================
-- 前台写入函数
-- ============================================================

create function public.create_post(p_game_id bigint, p_category text, p_title text, p_body text,
                                   p_media_ids uuid[] default '{}', p_client_key uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); v_id bigint; v_mentions uuid[];
begin
  perform private.require_writable_game(p_game_id);
  if p_category = 'announcement' then raise exception '「游戏公告」只能由官方账号发布' using errcode = '42501'; end if;
  if cardinality(coalesce(p_media_ids, '{}')) > 9 then raise exception '每帖最多 9 张图片' using errcode = '22023'; end if;
  if p_client_key is not null then
    select id into v_id from public.posts where author_user_id = v_uid and client_key = p_client_key;
    if v_id is not null then return v_id; end if;
  end if;
  if (select count(*) from public.posts where author_user_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception '发帖太频繁，请稍后再试' using errcode = 'P0001';
  end if;
  v_mentions := private.parse_mentions(p_body);
  perform private.bind_post_media(v_uid, p_media_ids);
  insert into public.posts (game_id, author_user_id, category, title, body, client_key)
  values (p_game_id, v_uid, p_category, btrim(p_title), btrim(coalesce(p_body, '')), p_client_key)
  returning id into v_id;
  insert into public.post_media (post_id, sort, media_id)
  select v_id, (o - 1)::smallint, x from unnest(coalesce(p_media_ids, '{}')) with ordinality as t(x, o);
  perform private.save_mentions('post', v_id, v_mentions, v_uid);
  return v_id;
exception
  when check_violation then raise exception '标题 1–40 字，正文不超过 10000 字' using errcode = '23514';
end;
$$;

-- 编辑自己的帖子（显示「已编辑」）
create function public.edit_post(p_id bigint, p_category text, p_title text, p_body text, p_media_ids uuid[] default '{}')
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); v_p public.posts; v_mentions uuid[];
begin
  select * into v_p from public.posts where id = p_id for update;
  if v_p.id is null or v_p.deleted_at is not null or v_p.author_user_id is distinct from v_uid then
    raise exception '帖子不存在或不能编辑' using errcode = 'P0002';
  end if;
  perform private.require_writable_game(v_p.game_id);
  if p_category = 'announcement' then raise exception '「游戏公告」只能由官方账号发布' using errcode = '42501'; end if;
  if cardinality(coalesce(p_media_ids, '{}')) > 9 then raise exception '每帖最多 9 张图片' using errcode = '22023'; end if;
  v_mentions := private.parse_mentions(p_body);
  perform private.bind_post_media(v_uid, p_media_ids);
  update public.posts set category = p_category, title = btrim(p_title), body = btrim(coalesce(p_body, '')), edited_at = now()
   where id = p_id;
  delete from public.post_media where post_id = p_id;
  insert into public.post_media (post_id, sort, media_id)
  select p_id, (o - 1)::smallint, x from unnest(coalesce(p_media_ids, '{}')) with ordinality as t(x, o);
  perform private.save_mentions('post', p_id, v_mentions, v_uid);
exception
  when check_violation then raise exception '标题 1–40 字，正文不超过 10000 字' using errcode = '23514';
end;
$$;

-- 删除帖子：本人，或管理员（写原因、记日志）
create function public.delete_post(p_id bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_p public.posts; v_admin boolean := private.is_admin();
begin
  if v_uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  select * into v_p from public.posts where id = p_id for update;
  if v_p.id is null or v_p.deleted_at is not null then raise exception '帖子不存在或已删除' using errcode = 'P0002'; end if;
  if not v_admin and v_p.author_user_id is distinct from v_uid then raise exception '只能删除自己的帖子' using errcode = '42501'; end if;
  update public.posts set deleted_at = now(), deleted_by = v_uid, delete_reason = left(btrim(p_reason), 200) where id = p_id;
  if v_admin then
    perform private.log_admin_action('post.delete', 'post', p_id::text, jsonb_build_object('reason', p_reason));
  end if;
end;
$$;

-- 发表评论或回复。p_parent_id 可以是一级评论，也可以是某条回复（这时挂到它的一级评论下，并「回复 @对方」）
create function public.create_comment(p_post_id bigint, p_body text, p_parent_id bigint default null,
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
  if (select count(*) from public.comments where author_user_id = v_uid and created_at > now() - interval '1 hour') >= 120 then
    raise exception '评论太频繁，请稍后再试' using errcode = 'P0001';
  end if;
  if p_parent_id is not null then
    select * into v_parent from public.comments where id = p_parent_id and post_id = p_post_id;
    if v_parent.id is null or v_parent.deleted_at is not null then raise exception '要回复的评论不存在' using errcode = 'P0002'; end if;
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

-- 删除评论：本人，或管理员
create function public.delete_comment(p_id bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_c public.comments; v_admin boolean := private.is_admin();
begin
  if v_uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  select * into v_c from public.comments where id = p_id for update;
  if v_c.id is null or v_c.deleted_at is not null then raise exception '评论不存在或已删除' using errcode = 'P0002'; end if;
  if not v_admin and v_c.author_user_id is distinct from v_uid then raise exception '只能删除自己的评论' using errcode = '42501'; end if;
  update public.comments set deleted_at = now(), deleted_by = v_uid, delete_reason = left(btrim(p_reason), 200) where id = p_id;
  if v_admin then
    perform private.log_admin_action('comment.delete', 'comment', p_id::text, jsonb_build_object('reason', p_reason));
  end if;
end;
$$;

-- 点赞 / 取消点赞帖子，返回操作后是否已赞（禁言不影响点赞，Q12）
create function public.toggle_post_like(p_post_id bigint) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  delete from public.post_likes where user_id = v_uid and post_id = p_post_id;
  if found then return false; end if;
  if not exists (select 1 from public.posts p join public.games g on g.id = p.game_id
                  where p.id = p_post_id and p.deleted_at is null and g.status in ('published', 'unpublished')) then
    raise exception '帖子不存在或已删除' using errcode = 'P0002';
  end if;
  insert into public.post_likes (user_id, post_id) values (v_uid, p_post_id);
  return true;
end;
$$;

create function public.toggle_post_favorite(p_post_id bigint) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  delete from public.post_favorites where user_id = v_uid and post_id = p_post_id;
  if found then return false; end if;
  if not exists (select 1 from public.posts p join public.games g on g.id = p.game_id
                  where p.id = p_post_id and p.deleted_at is null and g.status in ('published', 'unpublished')) then
    raise exception '帖子不存在或已删除' using errcode = 'P0002';
  end if;
  insert into public.post_favorites (user_id, post_id) values (v_uid, p_post_id);
  return true;
end;
$$;

create function public.toggle_comment_like(p_comment_id bigint) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  delete from public.comment_likes where user_id = v_uid and comment_id = p_comment_id;
  if found then return false; end if;
  if not exists (select 1 from public.comments c join public.posts p on p.id = c.post_id join public.games g on g.id = p.game_id
                  where c.id = p_comment_id and c.deleted_at is null and g.status in ('published', 'unpublished')) then
    raise exception '评论不存在或已删除' using errcode = 'P0002';
  end if;
  insert into public.comment_likes (user_id, comment_id) values (v_uid, p_comment_id);
  return true;
end;
$$;

-- 提交举报：校验对象存在并保存快照。私信、群聊相关的举报等第 5 批再开放
create function public.submit_report(p_target_type text, p_target_id text, p_reason text,
                                     p_detail text default '', p_evidence uuid[] default '{}')
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_snap jsonb; v_id bigint;
begin
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 30 then
    raise exception '今天举报次数太多了' using errcode = 'P0001';
  end if;
  case p_target_type
    when 'post' then
      select jsonb_build_object('title', p.title, 'body', left(p.body, 2000), 'game_id', p.game_id,
                                'author_user_id', p.author_user_id, 'official_account_id', p.official_account_id)
        into v_snap from public.posts p where p.id = p_target_id::bigint and p.deleted_at is null;
    when 'comment' then
      select jsonb_build_object('body', c.body, 'post_id', c.post_id, 'author_user_id', c.author_user_id,
                                'official_account_id', c.official_account_id)
        into v_snap from public.comments c where c.id = p_target_id::bigint and c.deleted_at is null;
    when 'user' then
      select jsonb_build_object('nickname', p.nickname, 'player_code', p.player_code, 'bio', p.bio, 'user_id', p.id)
        into v_snap from public.profiles p where p.player_code = p_target_id and p.deleted_at is null;
    else raise exception '暂不支持举报这类内容' using errcode = '22023';
  end case;
  if v_snap is null then raise exception '举报的内容不存在或已删除' using errcode = 'P0002'; end if;
  if p_evidence is not null and cardinality(p_evidence) > 0 then
    update public.media m set bound_at = coalesce(m.bound_at, now())
     where m.id = any (p_evidence) and m.purpose = 'report' and m.uploader_id = v_uid and m.deleted_at is null;
  end if;
  insert into public.reports (reporter_id, target_type, target_id, target_snapshot, reason, detail, evidence_media_ids)
  values (v_uid, p_target_type, p_target_id, v_snap, p_reason, btrim(coalesce(p_detail, '')), coalesce(p_evidence, '{}'))
  returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception '你已经举报过，正在处理中' using errcode = '23505';
  when check_violation then raise exception '举报原因不正确或说明超过 500 字' using errcode = '23514';
  when invalid_text_representation then raise exception '举报的内容不存在' using errcode = 'P0002';
end;
$$;

-- ============================================================
-- 后台函数
-- ============================================================

-- 以官方账号发帖（可用「游戏公告」）
create function public.admin_create_official_post(p_game_id bigint, p_category text, p_title text, p_body text,
                                                  p_media_ids uuid[] default '{}')
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_official bigint; v_id bigint;
begin
  select id into v_official from public.official_accounts where game_id = p_game_id;
  if v_official is null then raise exception '这款游戏没有官方账号' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.games where id = p_game_id and status <> 'deleted') then
    raise exception '游戏不存在' using errcode = 'P0002';
  end if;
  perform private.bind_post_media(v_admin, p_media_ids);
  insert into public.posts (game_id, official_account_id, created_by_admin_id, category, title, body)
  values (p_game_id, v_official, v_admin, p_category, btrim(p_title), btrim(coalesce(p_body, '')))
  returning id into v_id;
  insert into public.post_media (post_id, sort, media_id)
  select v_id, (o - 1)::smallint, x from unnest(coalesce(p_media_ids, '{}')) with ordinality as t(x, o);
  perform private.log_admin_action('post.official_create', 'post', v_id::text, jsonb_build_object('game_id', p_game_id, 'title', p_title));
  return v_id;
exception
  when check_violation then raise exception '标题 1–40 字，正文不超过 10000 字' using errcode = '23514';
end;
$$;

-- 以官方账号回复评论（Q14）
create function public.admin_official_comment(p_post_id bigint, p_body text, p_parent_id bigint default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_post public.posts; v_official bigint; v_parent public.comments;
        v_root bigint; v_reply_to uuid; v_id bigint;
begin
  select * into v_post from public.posts where id = p_post_id and deleted_at is null;
  if v_post.id is null then raise exception '帖子不存在或已删除' using errcode = 'P0002'; end if;
  select id into v_official from public.official_accounts where game_id = v_post.game_id;
  if p_parent_id is not null then
    select * into v_parent from public.comments where id = p_parent_id and post_id = p_post_id and deleted_at is null;
    if v_parent.id is null then raise exception '要回复的评论不存在' using errcode = 'P0002'; end if;
    v_root := coalesce(v_parent.parent_id, v_parent.id);
    if v_parent.depth = 2 then v_reply_to := v_parent.author_user_id; end if;
  end if;
  insert into public.comments (post_id, parent_id, depth, reply_to_user_id, official_account_id, created_by_admin_id, body)
  values (p_post_id, v_root, case when v_root is null then 1 else 2 end, v_reply_to, v_official, v_admin, btrim(p_body))
  returning id into v_id;
  perform private.log_admin_action('comment.official_create', 'comment', v_id::text, jsonb_build_object('post_id', p_post_id));
  return v_id;
end;
$$;

-- 处理举报：processing 标记处理中 / note 备注 / remove_content 删除被举报内容 / penalty 处罚作者 / resolve 已处理 / reject 不予处理
create function public.admin_handle_report(p_report_id bigint, p_action text, p_note text default null,
                                           p_penalty_type text default null, p_penalty_ends_at timestamptz default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin(); v_r public.reports; v_user uuid; v_penalty bigint;
begin
  select * into v_r from public.reports where id = p_report_id for update;
  if v_r.id is null then raise exception '举报不存在' using errcode = 'P0002'; end if;
  if v_r.status in ('resolved', 'rejected') and p_action <> 'note' then
    raise exception '这条举报已经处理完了' using errcode = '22023';
  end if;
  case p_action
    when 'processing' then update public.reports set status = 'processing' where id = p_report_id;
    when 'note' then null;
    when 'remove_content' then
      if v_r.target_type = 'post' then
        update public.posts set deleted_at = now(), deleted_by = v_admin, delete_reason = left(coalesce(p_note, '违规'), 200)
         where id = v_r.target_id::bigint and deleted_at is null;
      elsif v_r.target_type = 'comment' then
        update public.comments set deleted_at = now(), deleted_by = v_admin, delete_reason = left(coalesce(p_note, '违规'), 200)
         where id = v_r.target_id::bigint and deleted_at is null;
      else raise exception '这类举报不能删除内容' using errcode = '22023';
      end if;
      update public.reports set status = 'processing' where id = p_report_id and status = 'pending';
    when 'penalty' then
      v_user := case v_r.target_type
        when 'user' then (v_r.target_snapshot ->> 'user_id')::uuid
        else (v_r.target_snapshot ->> 'author_user_id')::uuid end;
      if v_user is null then raise exception '找不到要处罚的玩家（官方账号不能处罚）' using errcode = '22023'; end if;
      v_penalty := public.admin_apply_penalty(v_user, p_penalty_type, coalesce(p_note, '违规'), p_penalty_ends_at, p_report_id);
      update public.reports set status = 'processing' where id = p_report_id and status = 'pending';
    when 'resolve' then
      update public.reports set status = 'resolved', handled_by = v_admin, handled_at = now(), admin_note = left(p_note, 500)
       where id = p_report_id;
    when 'reject' then
      update public.reports set status = 'rejected', handled_by = v_admin, handled_at = now(), admin_note = left(p_note, 500)
       where id = p_report_id;
    else raise exception '未知的处理动作' using errcode = '22023';
  end case;
  insert into public.report_actions (report_id, admin_id, action, penalty_id, note)
  values (p_report_id, v_admin, p_action, v_penalty, left(p_note, 500));
  perform private.log_admin_action('report.' || p_action, 'report', p_report_id::text,
    jsonb_build_object('penalty_id', v_penalty, 'note', p_note));
end;
$$;

-- ============================================================
-- 函数执行权限
-- ============================================================
revoke execute on function private.count_post_like(), private.count_post_favorite(), private.count_comment_like(),
  private.count_comment(), private.count_user_post(), private.require_speaker(), private.require_writable_game(bigint),
  private.bind_post_media(uuid, uuid[]), private.parse_mentions(text), private.save_mentions(text, bigint, uuid[], uuid),
  private.author_json(uuid, bigint), private.recompute_hot_scores()
  from public, anon, authenticated;

grant execute on function public.list_posts(bigint, text, text, text, bigint, integer),
  public.get_post(bigint), public.list_comments(bigint, timestamptz, bigint, integer)
  to anon, authenticated;

revoke execute on function public.create_post(bigint, text, text, text, uuid[], uuid),
  public.edit_post(bigint, text, text, text, uuid[]), public.delete_post(bigint, text),
  public.create_comment(bigint, text, bigint, uuid), public.delete_comment(bigint, text),
  public.toggle_post_like(bigint), public.toggle_post_favorite(bigint), public.toggle_comment_like(bigint),
  public.submit_report(text, text, text, text, uuid[]),
  public.admin_create_official_post(bigint, text, text, text, uuid[]),
  public.admin_official_comment(bigint, text, bigint),
  public.admin_handle_report(bigint, text, text, text, timestamptz)
  from public, anon;
grant execute on function public.create_post(bigint, text, text, text, uuid[], uuid),
  public.edit_post(bigint, text, text, text, uuid[]), public.delete_post(bigint, text),
  public.create_comment(bigint, text, bigint, uuid), public.delete_comment(bigint, text),
  public.toggle_post_like(bigint), public.toggle_post_favorite(bigint), public.toggle_comment_like(bigint),
  public.submit_report(text, text, text, text, uuid[]),
  public.admin_create_official_post(bigint, text, text, text, uuid[]),
  public.admin_official_comment(bigint, text, bigint),
  public.admin_handle_report(bigint, text, text, text, timestamptz)
  to authenticated;

-- 每 10 分钟重算帖子热度
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('recompute-hot-scores', '*/10 * * * *', 'select private.recompute_hot_scores()');
  end if;
end;
$$;

-- 第 1 批留下的外键
alter table public.user_penalties
  add constraint user_penalties_report_fk foreign key (report_id) references public.reports (id);
