-- 官方账号主页（2026-12-07 用户新增规则）：玩家可以点开游戏官方账号的主页，关注它、看它发的帖子。
-- 官方账号仍不能被私信（Q14）。

-- 作者信息里带上官方账号 id，前台才能链接到主页
create or replace function private.author_json(p_user uuid, p_official bigint) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case
    when p_official is not null then (
      select jsonb_build_object('type', 'official', 'id', o.id, 'name', o.name, 'avatar_key', m.object_key)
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

-- 官方账号资料。游戏已删除或还是草稿时不显示
create function public.get_official_account(p_id bigint)
returns table (id bigint, name text, avatar_key text, follower_count integer, post_count integer,
               game_id bigint, game_name text, game_slug text, game_status text, i_follow boolean)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, m.object_key, o.follower_count,
         (select count(*)::integer from public.posts p where p.official_account_id = o.id and p.deleted_at is null),
         g.id, g.name, g.slug, g.status,
         exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_official_id = o.id)
    from public.official_accounts o
    join public.games g on g.id = o.game_id and g.status in ('published', 'unpublished')
    left join public.media m on m.id = o.avatar_media_id
   where o.id = p_id;
$$;

-- 官方账号发过的帖子（最新在前，游标：created_at + id）
create function public.list_official_posts(p_id bigint, p_after_at timestamptz default null, p_after_id bigint default null)
returns table (id bigint, category text, title text, excerpt text, image_keys text[], like_count integer,
               comment_count integer, created_at timestamptz, edited_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.category, p.title,
         left(btrim(regexp_replace(p.body, '\[图[1-9]\]|\s+', ' ', 'g')), 120),
         array(select mm.object_key from public.post_media pm join public.media mm on mm.id = pm.media_id
                where pm.post_id = p.id order by pm.sort limit 3),
         p.like_count, p.comment_count, p.created_at, p.edited_at
    from public.posts p
    join public.games g on g.id = p.game_id and g.status in ('published', 'unpublished')
   where p.official_account_id = p_id and p.deleted_at is null
     and (p_after_at is null or (p.created_at, p.id) < (p_after_at, p_after_id))
   order by p.created_at desc, p.id desc
   limit 20;
$$;

grant execute on function public.get_official_account(bigint), public.list_official_posts(bigint, timestamptz, bigint)
  to anon, authenticated;
