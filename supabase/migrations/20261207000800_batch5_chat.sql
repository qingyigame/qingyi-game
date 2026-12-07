-- 第 5 批：私信与群聊（9 张表）
-- 设计稿：「青衣游戏 详细数据库设计 v1」第 5 节、第 8 节实时推送（2026-12-07 用户确认）
-- 规则：只有好友能私信，拉黑后不能私信（共同群聊照常）；禁言不能发私信和群消息（Q12）；
-- 2 分钟内可撤回，超时只能对自己隐藏（Q3）；群上限 100 人、管理员最多 5 人（Q9）；
-- 普通成员可邀请，群主可关闭（Q4）；邀请需对方同意，7 天过期（Q8）；只能看入群之后的消息（D7）。

-- ============================================================
-- 表
-- ============================================================

create table public.direct_conversations (
  id              bigint generated always as identity primary key,
  user_low_id     uuid not null references public.profiles (id),
  user_high_id    uuid not null references public.profiles (id),
  last_message_id bigint,
  last_message_at timestamptz,
  created_at      timestamptz not null default now(),
  unique (user_low_id, user_high_id),
  check (user_low_id < user_high_id)
);

create table public.direct_conversation_members (
  conversation_id      bigint not null references public.direct_conversations (id),
  user_id              uuid not null references public.profiles (id),
  last_read_message_id bigint not null default 0,
  cleared_before_id    bigint not null default 0,
  hidden_at            timestamptz,
  muted                boolean not null default false,
  primary key (conversation_id, user_id)
);
create index direct_conversation_members_user_idx on public.direct_conversation_members (user_id);

create table public.direct_messages (
  id              bigint generated always as identity primary key,
  conversation_id bigint not null references public.direct_conversations (id),
  sender_id       uuid not null references public.profiles (id),
  kind            text not null default 'text' check (kind in ('text', 'image')),
  body            text not null default '' check (char_length(body) <= 1000),
  media_id        uuid references public.media (id),
  recalled_at     timestamptz,
  created_at      timestamptz not null default now(),
  check (kind <> 'image' or media_id is not null or recalled_at is not null),
  check (kind <> 'text' or btrim(body) <> '' or recalled_at is not null)
);
create index direct_messages_conv_idx on public.direct_messages (conversation_id, id desc);

create table public.direct_message_hidden (
  user_id    uuid not null references public.profiles (id),
  message_id bigint not null references public.direct_messages (id),
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

create table public.chat_groups (
  id                  bigint generated always as identity primary key,
  name                text not null check (char_length(btrim(name)) between 1 and 20),
  avatar_media_id     uuid references public.media (id),
  owner_id            uuid not null references public.profiles (id),
  member_count        integer not null default 0 check (member_count between 0 and 100),
  allow_member_invite boolean not null default true,
  last_message_id     bigint,
  last_message_at     timestamptz,
  created_at          timestamptz not null default now(),
  dissolved_at        timestamptz
);

create table public.group_members (
  group_id             bigint not null references public.chat_groups (id),
  user_id              uuid not null references public.profiles (id),
  role                 text not null default 'member' check (role in ('owner', 'admin', 'member')),
  last_read_message_id bigint not null default 0,
  muted                boolean not null default false,
  joined_at            timestamptz not null default now(),
  first_message_id     bigint not null default 0,  -- 入群时群里最后一条消息 id，只能看这之后的（D7）
  primary key (group_id, user_id)
);
create unique index group_members_one_owner on public.group_members (group_id) where role = 'owner';
create index group_members_user_idx on public.group_members (user_id);

create table public.group_invitations (
  id           bigint generated always as identity primary key,
  group_id     bigint not null references public.chat_groups (id),
  inviter_id   uuid not null references public.profiles (id),
  invitee_id   uuid not null references public.profiles (id),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  expires_at   timestamptz not null default now() + interval '7 days'
);
create unique index group_invitations_one_pending on public.group_invitations (group_id, invitee_id) where status = 'pending';
create index group_invitations_invitee_idx on public.group_invitations (invitee_id, status);

create table public.group_messages (
  id          bigint generated always as identity primary key,
  group_id    bigint not null references public.chat_groups (id),
  sender_id   uuid references public.profiles (id),  -- 系统提示为空
  kind        text not null default 'text' check (kind in ('text', 'image', 'system')),
  body        text not null default '' check (char_length(body) <= 1000),
  media_id    uuid references public.media (id),
  recalled_at timestamptz,
  deleted_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  check (kind = 'system' or sender_id is not null)
);
create index group_messages_group_idx on public.group_messages (group_id, id desc);

create table public.group_message_hidden (
  user_id    uuid not null references public.profiles (id),
  message_id bigint not null references public.group_messages (id),
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

-- 群邀请也进「好友通知」
alter table public.interaction_notifications drop constraint interaction_notifications_kind_check;
alter table public.interaction_notifications add constraint interaction_notifications_kind_check
  check (kind in ('reply', 'mention', 'like', 'favorite', 'friend_request', 'friend_accepted', 'new_follower', 'group_invite'));
alter table public.interaction_notifications drop constraint interaction_notifications_object_type_check;
alter table public.interaction_notifications add constraint interaction_notifications_object_type_check
  check (object_type in ('post', 'comment', 'friend_request', 'user', 'group_invitation'));

-- ============================================================
-- 权限：表不对前台开放，全部走函数（管理员可查，用于处理举报）
-- ============================================================
revoke all on public.direct_conversations, public.direct_conversation_members, public.direct_messages,
  public.direct_message_hidden, public.chat_groups, public.group_members, public.group_invitations,
  public.group_messages, public.group_message_hidden
  from anon, authenticated;
alter table public.direct_conversations        enable row level security;
alter table public.direct_conversation_members enable row level security;
alter table public.direct_messages             enable row level security;
alter table public.direct_message_hidden       enable row level security;
alter table public.chat_groups                 enable row level security;
alter table public.group_members               enable row level security;
alter table public.group_invitations           enable row level security;
alter table public.group_messages              enable row level security;
alter table public.group_message_hidden        enable row level security;
grant select on public.chat_groups, public.group_members, public.direct_messages, public.group_messages to authenticated;
create policy chat_groups_admin on public.chat_groups for select to authenticated using (private.is_admin());
create policy group_members_admin on public.group_members for select to authenticated using (private.is_admin());
create policy direct_messages_admin on public.direct_messages for select to authenticated using (private.is_admin());
create policy group_messages_admin on public.group_messages for select to authenticated using (private.is_admin());

-- ============================================================
-- 实时推送：每个玩家一个私有频道 user:<id>，只有本人能订阅（第 8 节）
-- 本地测试库没有 realtime，自动跳过
-- ============================================================
create function private.push(p_user uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_user is null or to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then return; end if;
  execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, 'user:' || p_user::text;
exception when others then
  raise warning 'realtime push failed: %', sqlerrm;  -- 推送失败不影响发消息
end;
$$;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute $p$create policy "user channel owner can listen" on realtime.messages for select to authenticated
      using (realtime.topic() = 'user:' || auth.uid()::text)$p$;
  end if;
end;
$$;

-- 新的互动通知也推一下，让红点及时出现
create function private.push_notification() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.push(new.recipient_id, 'notify', jsonb_build_object('kind', new.kind));
  return null;
end;
$$;
create trigger interaction_notifications_push after insert or update of updated_at on public.interaction_notifications
  for each row execute function private.push_notification();

-- ============================================================
-- 内部函数
-- ============================================================
create function private.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.friendships where user_low_id = least(a, b) and user_high_id = greatest(a, b));
$$;

-- 聊天图片：本人上传、用途 chat（私有桶）
create function private.bind_chat_media(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_id is null then return; end if;
  update public.media set bound_at = coalesce(bound_at, now())
   where id = p_id and purpose = 'chat' and uploader_id = p_user and deleted_at is null;
  if not found then raise exception '图片无效' using errcode = '22023'; end if;
end;
$$;

create function private.user_brief(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('player_code', p.player_code,
           'nickname', case when p.deleted_at is null then p.nickname else '已注销用户' end,
           'avatar_key', case when p.deleted_at is null then m.object_key end, 'default_avatar', p.default_avatar)
    from public.profiles p left join public.media m on m.id = p.avatar_media_id where p.id = p_user;
$$;

create function private.group_role(p_group bigint, p_user uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.role from public.group_members m join public.chat_groups g on g.id = m.group_id
   where m.group_id = p_group and m.user_id = p_user and g.dissolved_at is null;
$$;

create function private.require_group_role(p_group bigint, p_roles text[]) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare v text := private.group_role(p_group, auth.uid());
begin
  if v is null then raise exception '你不在这个群里，或群已解散' using errcode = '42501'; end if;
  if not v = any (p_roles) then raise exception '没有权限' using errcode = '42501'; end if;
  return v;
end;
$$;

-- 群里发一条系统提示，并推送给全体成员
create function private.group_system_message(p_group bigint, p_text text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_id bigint;
begin
  insert into public.group_messages (group_id, kind, body) values (p_group, 'system', left(p_text, 1000)) returning id into v_id;
end;
$$;

-- 新消息：更新会话 / 群的最后一条，推送
create function private.on_direct_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare c public.direct_conversations;
begin
  if tg_op = 'INSERT' then
    update public.direct_conversations set last_message_id = new.id, last_message_at = new.created_at
     where id = new.conversation_id returning * into c;
    -- 对方删掉的会话，有新消息时重新出现
    update public.direct_conversation_members set hidden_at = null where conversation_id = new.conversation_id and hidden_at is not null;
    update public.direct_conversation_members set last_read_message_id = new.id
     where conversation_id = new.conversation_id and user_id = new.sender_id;
  else
    select * into c from public.direct_conversations where id = new.conversation_id;
  end if;
  perform private.push(c.user_low_id, 'dm', jsonb_build_object('conversation_id', c.id, 'message_id', new.id));
  perform private.push(c.user_high_id, 'dm', jsonb_build_object('conversation_id', c.id, 'message_id', new.id));
  return null;
end;
$$;
create trigger direct_messages_after after insert or update of recalled_at on public.direct_messages
  for each row execute function private.on_direct_message();

create function private.on_group_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    update public.chat_groups set last_message_id = new.id, last_message_at = new.created_at where id = new.group_id;
    if new.sender_id is not null then
      update public.group_members set last_read_message_id = new.id where group_id = new.group_id and user_id = new.sender_id;
    end if;
  end if;
  for r in select user_id from public.group_members where group_id = new.group_id loop
    perform private.push(r.user_id, 'group', jsonb_build_object('group_id', new.group_id, 'message_id', new.id));
  end loop;
  return null;
end;
$$;
create trigger group_messages_after after insert or update of recalled_at, deleted_by on public.group_messages
  for each row execute function private.on_group_message();

-- 成员数
create function private.count_group_member() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chat_groups set member_count = member_count + case when tg_op = 'INSERT' then 1 else -1 end
   where id = coalesce(new.group_id, old.group_id);
  return null;
end;
$$;
create trigger group_members_count after insert or delete on public.group_members
  for each row execute function private.count_group_member();

-- 拉黑后作废两人之间待处理的群邀请
create function private.on_block_cancel_invites() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.group_invitations set status = 'cancelled', responded_at = now()
   where status = 'pending' and ((inviter_id = new.blocker_id and invitee_id = new.blocked_id)
                              or (inviter_id = new.blocked_id and invitee_id = new.blocker_id));
  return null;
end;
$$;
create trigger blocks_cancel_invites after insert on public.blocks
  for each row execute function private.on_block_cancel_invites();

-- ============================================================
-- 私信
-- ============================================================

-- 打开和某位好友的会话（没有就建），返回会话 id
create function public.open_direct_conversation(p_player_code text) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_to uuid; v_id bigint;
begin
  select id into v_to from public.profiles where player_code = p_player_code and deleted_at is null;
  if v_to is null or v_to = v_uid then raise exception '玩家不存在' using errcode = 'P0002'; end if;
  select id into v_id from public.direct_conversations where user_low_id = least(v_uid, v_to) and user_high_id = greatest(v_uid, v_to);
  if v_id is null then
    if not private.are_friends(v_uid, v_to) then raise exception '成为好友后才能私信' using errcode = '42501'; end if;
    insert into public.direct_conversations (user_low_id, user_high_id) values (least(v_uid, v_to), greatest(v_uid, v_to))
    on conflict (user_low_id, user_high_id) do update set user_low_id = excluded.user_low_id
    returning id into v_id;
    insert into public.direct_conversation_members (conversation_id, user_id) values (v_id, v_uid), (v_id, v_to)
    on conflict do nothing;
  end if;
  update public.direct_conversation_members set hidden_at = null where conversation_id = v_id and user_id = v_uid;
  return v_id;
end;
$$;

create function public.send_direct_message(p_conversation_id bigint, p_body text default '', p_media_id uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); c public.direct_conversations; v_to uuid; v_id bigint;
begin
  select * into c from public.direct_conversations where id = p_conversation_id and v_uid in (user_low_id, user_high_id);
  if c.id is null then raise exception '会话不存在' using errcode = 'P0002'; end if;
  v_to := case when c.user_low_id = v_uid then c.user_high_id else c.user_low_id end;
  if private.blocked_between(v_uid, v_to) then raise exception '你们之间有拉黑，不能私信' using errcode = '42501'; end if;
  if not private.are_friends(v_uid, v_to) then raise exception '你们已不是好友，不能私信' using errcode = '42501'; end if;
  if (select count(*) from public.direct_messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception '发得太快了，歇一会儿' using errcode = 'P0001';
  end if;
  perform private.bind_chat_media(v_uid, p_media_id);
  insert into public.direct_messages (conversation_id, sender_id, kind, body, media_id)
  values (c.id, v_uid, case when p_media_id is null then 'text' else 'image' end, btrim(coalesce(p_body, '')), p_media_id)
  returning id into v_id;
  return v_id;
exception
  when check_violation then raise exception '消息不能为空，且不超过 1000 字' using errcode = '23514';
end;
$$;

-- 我的私信列表
create function public.list_direct_conversations()
returns table (id bigint, other jsonb, last_message_at timestamptz, last_preview text, unread integer, muted boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id,
         private.user_brief(case when c.user_low_id = auth.uid() then c.user_high_id else c.user_low_id end),
         c.last_message_at,
         (select case when d.recalled_at is not null then '[已撤回]' when d.kind = 'image' then '[图片]' else left(d.body, 40) end
            from public.direct_messages d where d.id = c.last_message_id and d.id > m.cleared_before_id),
         (select count(*)::integer from public.direct_messages d
           where d.conversation_id = c.id and d.id > greatest(m.last_read_message_id, m.cleared_before_id)
             and d.sender_id <> auth.uid() and d.recalled_at is null),
         m.muted
    from public.direct_conversation_members m
    join public.direct_conversations c on c.id = m.conversation_id
   where m.user_id = auth.uid() and m.hidden_at is null
   order by coalesce(c.last_message_at, c.created_at) desc
   limit 200;
$$;

-- 会话消息（按 id 倒序，p_before_id 往前翻）
create function public.list_direct_messages(p_conversation_id bigint, p_before_id bigint default null, p_limit integer default 50)
returns table (id bigint, sender jsonb, is_mine boolean, kind text, body text, media_id uuid, recalled boolean,
               created_at timestamptz, can_recall boolean)
language sql stable security definer set search_path = ''
as $$
  select d.id, private.user_brief(d.sender_id), d.sender_id = auth.uid(), d.kind,
         case when d.recalled_at is null then d.body else '' end,
         case when d.recalled_at is null then d.media_id end,
         d.recalled_at is not null, d.created_at,
         d.sender_id = auth.uid() and d.recalled_at is null and d.created_at > now() - interval '2 minutes'
    from public.direct_messages d
    join public.direct_conversation_members m on m.conversation_id = d.conversation_id and m.user_id = auth.uid()
   where d.conversation_id = p_conversation_id and d.id > m.cleared_before_id
     and (p_before_id is null or d.id < p_before_id)
     and not exists (select 1 from public.direct_message_hidden h where h.user_id = auth.uid() and h.message_id = d.id)
   order by d.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create function public.get_direct_conversation(p_conversation_id bigint)
returns table (id bigint, other jsonb, is_friend boolean, blocked boolean, muted boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id, private.user_brief(o.uid), private.are_friends(auth.uid(), o.uid), private.blocked_between(auth.uid(), o.uid), m.muted
    from public.direct_conversations c
    join public.direct_conversation_members m on m.conversation_id = c.id and m.user_id = auth.uid()
    cross join lateral (select case when c.user_low_id = auth.uid() then c.user_high_id else c.user_low_id end as uid) o
   where c.id = p_conversation_id;
$$;

create function public.mark_direct_read(p_conversation_id bigint) returns void
language sql security definer set search_path = ''
as $$
  update public.direct_conversation_members m
     set last_read_message_id = coalesce((select c.last_message_id from public.direct_conversations c where c.id = m.conversation_id), 0)
   where m.conversation_id = p_conversation_id and m.user_id = auth.uid();
$$;

-- 2 分钟内撤回；超时只能对自己隐藏
create function public.recall_direct_message(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  update public.direct_messages set recalled_at = now(), body = ''
   where id = p_id and sender_id = v_uid and recalled_at is null and created_at > now() - interval '2 minutes';
  if not found then raise exception '超过 2 分钟不能撤回，可以选择「删除」只对自己隐藏' using errcode = '22023'; end if;
end;
$$;

create function public.hide_direct_message(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  if not exists (select 1 from public.direct_messages d join public.direct_conversation_members m
                  on m.conversation_id = d.conversation_id and m.user_id = v_uid where d.id = p_id) then
    raise exception '消息不存在' using errcode = 'P0002';
  end if;
  insert into public.direct_message_hidden (user_id, message_id) values (v_uid, p_id) on conflict do nothing;
end;
$$;

-- 删除会话：清空我这边的记录并从列表隐藏
create function public.clear_direct_conversation(p_conversation_id bigint) returns void
language sql security definer set search_path = ''
as $$
  update public.direct_conversation_members m
     set cleared_before_id = coalesce((select c.last_message_id from public.direct_conversations c where c.id = m.conversation_id), 0),
         last_read_message_id = coalesce((select c.last_message_id from public.direct_conversations c where c.id = m.conversation_id), 0),
         hidden_at = now()
   where m.conversation_id = p_conversation_id and m.user_id = auth.uid();
$$;

create function public.set_direct_muted(p_conversation_id bigint, p_muted boolean) returns void
language sql security definer set search_path = ''
as $$
  update public.direct_conversation_members set muted = p_muted where conversation_id = p_conversation_id and user_id = auth.uid();
$$;

-- ============================================================
-- 群聊
-- ============================================================

-- 建群，同时邀请好友
create function public.create_group(p_name text, p_invite_codes text[] default '{}') returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); v_id bigint;
begin
  if (select count(*) from public.chat_groups where owner_id = v_uid and dissolved_at is null) >= 20 then
    raise exception '每人最多创建 20 个群' using errcode = 'P0001';
  end if;
  insert into public.chat_groups (name, owner_id) values (btrim(p_name), v_uid) returning id into v_id;
  insert into public.group_members (group_id, user_id, role) values (v_id, v_uid, 'owner');
  perform private.group_system_message(v_id, (select nickname from public.profiles where id = v_uid) || ' 创建了群聊');
  if cardinality(coalesce(p_invite_codes, '{}')) > 0 then
    perform public.invite_to_group(v_id, p_invite_codes);
  end if;
  return v_id;
exception
  when check_violation then raise exception '群名称 1–20 字' using errcode = '23514';
end;
$$;

-- 邀请好友入群（对方同意后才进群）
create function public.invite_to_group(p_group_id bigint, p_codes text[]) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_role text; g public.chat_groups; r record; v_n integer := 0; v_inv bigint;
begin
  v_role := private.require_group_role(p_group_id, array['owner', 'admin', 'member']);
  select * into g from public.chat_groups where id = p_group_id;
  if v_role = 'member' and not g.allow_member_invite then raise exception '群主关闭了成员邀请' using errcode = '42501'; end if;
  if cardinality(coalesce(p_codes, '{}')) > 50 then raise exception '一次最多邀请 50 人' using errcode = '22023'; end if;
  for r in select p.id, p.player_code from public.profiles p where p.player_code = any (p_codes) and p.deleted_at is null loop
    if not private.are_friends(v_uid, r.id) then raise exception '只能邀请好友（%）', r.player_code using errcode = '42501'; end if;
    if exists (select 1 from public.group_members where group_id = p_group_id and user_id = r.id) then continue; end if;
    update public.group_invitations set status = 'expired' where group_id = p_group_id and invitee_id = r.id
       and status = 'pending' and expires_at <= now();
    insert into public.group_invitations (group_id, inviter_id, invitee_id) values (p_group_id, v_uid, r.id)
    on conflict (group_id, invitee_id) where status = 'pending' do nothing
    returning id into v_inv;
    if v_inv is not null then
      perform private.notify(r.id, v_uid, 'group_invite', 'group_invitation', v_inv, g.name);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

-- 处理群邀请：accept / reject（被邀请人），cancel（邀请人）
create function public.respond_group_invitation(p_id bigint, p_action text) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); inv public.group_invitations; g public.chat_groups;
begin
  select * into inv from public.group_invitations where id = p_id for update;
  if inv.id is null or inv.status <> 'pending' then raise exception '这条邀请已经处理过了' using errcode = 'P0002'; end if;
  if inv.expires_at <= now() then
    update public.group_invitations set status = 'expired' where id = p_id;
    raise exception '邀请已过期' using errcode = '22023';
  end if;
  if p_action = 'cancel' then
    if inv.inviter_id <> v_uid then raise exception '只能撤回自己发的邀请' using errcode = '42501'; end if;
    update public.group_invitations set status = 'cancelled', responded_at = now() where id = p_id;
    return inv.group_id;
  end if;
  if inv.invitee_id <> v_uid then raise exception '这不是给你的邀请' using errcode = '42501'; end if;
  if p_action = 'reject' then
    update public.group_invitations set status = 'rejected', responded_at = now() where id = p_id;
    return inv.group_id;
  elsif p_action <> 'accept' then
    raise exception '未知的操作' using errcode = '22023';
  end if;
  -- 先锁住群再数人数，防止两人同时抢最后一个位置
  select * into g from public.chat_groups where id = inv.group_id for update;
  if g.dissolved_at is not null then raise exception '群已解散' using errcode = '22023'; end if;
  if g.member_count >= 100 then raise exception '群已满（100 人）' using errcode = '22023'; end if;
  update public.group_invitations set status = 'accepted', responded_at = now() where id = p_id;
  insert into public.group_members (group_id, user_id, role, first_message_id, last_read_message_id)
  values (g.id, v_uid, 'member', coalesce(g.last_message_id, 0), coalesce(g.last_message_id, 0))
  on conflict do nothing;
  perform private.group_system_message(g.id, (select nickname from public.profiles where id = v_uid) || ' 加入了群聊');
  return g.id;
end;
$$;

create function public.send_group_message(p_group_id bigint, p_body text default '', p_media_id uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); v_id bigint;
begin
  perform private.require_group_role(p_group_id, array['owner', 'admin', 'member']);
  if (select count(*) from public.group_messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception '发得太快了，歇一会儿' using errcode = 'P0001';
  end if;
  if p_media_id is null and btrim(coalesce(p_body, '')) = '' then raise exception '消息不能为空' using errcode = '23514'; end if;
  perform private.bind_chat_media(v_uid, p_media_id);
  insert into public.group_messages (group_id, sender_id, kind, body, media_id)
  values (p_group_id, v_uid, case when p_media_id is null then 'text' else 'image' end, btrim(coalesce(p_body, '')), p_media_id)
  returning id into v_id;
  return v_id;
exception
  when check_violation then raise exception '消息不超过 1000 字' using errcode = '23514';
end;
$$;

create function public.list_my_groups()
returns table (id bigint, name text, avatar_key text, member_count integer, role text, last_message_at timestamptz,
               last_preview text, unread integer, muted boolean)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name, a.object_key, g.member_count, m.role, g.last_message_at,
         (select case when x.recalled_at is not null then '[已撤回]' when x.deleted_by is not null then '[已删除]'
                      when x.kind = 'image' then '[图片]' else left(x.body, 40) end
            from public.group_messages x where x.id = g.last_message_id and x.id > m.first_message_id),
         (select count(*)::integer from public.group_messages x
           where x.group_id = g.id and x.id > greatest(m.last_read_message_id, m.first_message_id)
             and x.sender_id is distinct from auth.uid() and x.kind <> 'system' and x.recalled_at is null and x.deleted_by is null),
         m.muted
    from public.group_members m
    join public.chat_groups g on g.id = m.group_id and g.dissolved_at is null
    left join public.media a on a.id = g.avatar_media_id
   where m.user_id = auth.uid()
   order by coalesce(g.last_message_at, g.created_at) desc;
$$;

create function public.get_group(p_group_id bigint)
returns table (id bigint, name text, avatar_key text, member_count integer, allow_member_invite boolean, my_role text, muted boolean)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name, a.object_key, g.member_count, g.allow_member_invite, m.role, m.muted
    from public.chat_groups g
    join public.group_members m on m.group_id = g.id and m.user_id = auth.uid()
    left join public.media a on a.id = g.avatar_media_id
   where g.id = p_group_id and g.dissolved_at is null;
$$;

create function public.list_group_members(p_group_id bigint)
returns table (member jsonb, role text, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select private.user_brief(m.user_id), m.role, m.joined_at
    from public.group_members m
   where m.group_id = p_group_id and private.group_role(p_group_id, auth.uid()) is not null
   order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.joined_at;
$$;

create function public.list_group_messages(p_group_id bigint, p_before_id bigint default null, p_limit integer default 50)
returns table (id bigint, sender jsonb, sender_role text, is_mine boolean, kind text, body text, media_id uuid,
               recalled boolean, deleted boolean, created_at timestamptz, can_recall boolean, can_delete boolean)
language sql stable security definer set search_path = ''
as $$
  select x.id, case when x.sender_id is not null then private.user_brief(x.sender_id) end,
         sm.role, x.sender_id = auth.uid(), x.kind,
         case when x.recalled_at is null and x.deleted_by is null then x.body else '' end,
         case when x.recalled_at is null and x.deleted_by is null then x.media_id end,
         x.recalled_at is not null, x.deleted_by is not null, x.created_at,
         x.sender_id = auth.uid() and x.recalled_at is null and x.deleted_by is null and x.created_at > now() - interval '2 minutes',
         x.kind <> 'system' and x.recalled_at is null and x.deleted_by is null and x.sender_id <> auth.uid()
           and (me.role = 'owner' or (me.role = 'admin' and coalesce(sm.role, 'member') = 'member'))
    from public.group_messages x
    join public.group_members me on me.group_id = x.group_id and me.user_id = auth.uid()
    join public.chat_groups g on g.id = x.group_id and g.dissolved_at is null
    left join public.group_members sm on sm.group_id = x.group_id and sm.user_id = x.sender_id
   where x.group_id = p_group_id and x.id > me.first_message_id
     and (p_before_id is null or x.id < p_before_id)
     and not exists (select 1 from public.group_message_hidden h where h.user_id = auth.uid() and h.message_id = x.id)
   order by x.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create function public.mark_group_read(p_group_id bigint) returns void
language sql security definer set search_path = ''
as $$
  update public.group_members m
     set last_read_message_id = coalesce((select g.last_message_id from public.chat_groups g where g.id = m.group_id), 0)
   where m.group_id = p_group_id and m.user_id = auth.uid();
$$;

create function public.recall_group_message(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  update public.group_messages set recalled_at = now(), body = ''
   where id = p_id and sender_id = v_uid and recalled_at is null and created_at > now() - interval '2 minutes';
  if not found then raise exception '超过 2 分钟不能撤回，可以选择「删除」只对自己隐藏' using errcode = '22023'; end if;
end;
$$;

-- 群主可删任何人的消息，管理员只能删普通成员的（Q3）
create function public.delete_group_message(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); x public.group_messages; v_me text; v_sender text;
begin
  select * into x from public.group_messages where id = p_id;
  if x.id is null or x.kind = 'system' then raise exception '消息不存在' using errcode = 'P0002'; end if;
  v_me := private.require_group_role(x.group_id, array['owner', 'admin']);
  v_sender := coalesce(private.group_role(x.group_id, x.sender_id), 'member');
  if v_me = 'admin' and v_sender <> 'member' then raise exception '管理员只能删除普通成员的消息' using errcode = '42501'; end if;
  update public.group_messages set deleted_by = v_uid, body = '' where id = p_id and deleted_by is null;
end;
$$;

create function public.hide_group_message(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player();
begin
  if private.group_role((select group_id from public.group_messages where id = p_id), v_uid) is null then
    raise exception '消息不存在' using errcode = 'P0002';
  end if;
  insert into public.group_message_hidden (user_id, message_id) values (v_uid, p_id) on conflict do nothing;
end;
$$;

-- 改群名、群头像、成员邀请开关（开关只有群主能改）
create function public.update_group(p_group_id bigint, p_name text default null, p_avatar_media_id uuid default null,
                                    p_allow_member_invite boolean default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_speaker(); v_role text; g public.chat_groups;
begin
  v_role := private.require_group_role(p_group_id, array['owner', 'admin']);
  if p_allow_member_invite is not null and v_role <> 'owner' then raise exception '只有群主能改邀请设置' using errcode = '42501'; end if;
  if p_avatar_media_id is not null then
    update public.media set bound_at = coalesce(bound_at, now())
     where id = p_avatar_media_id and purpose = 'avatar' and uploader_id = v_uid and deleted_at is null;
    if not found then raise exception '图片无效' using errcode = '22023'; end if;
  end if;
  select * into g from public.chat_groups where id = p_group_id;
  update public.chat_groups set
    name = coalesce(nullif(btrim(p_name), ''), name),
    avatar_media_id = coalesce(p_avatar_media_id, avatar_media_id),
    allow_member_invite = coalesce(p_allow_member_invite, allow_member_invite)
   where id = p_group_id;
  if p_name is not null and btrim(p_name) <> g.name then
    perform private.group_system_message(p_group_id, (select nickname from public.profiles where id = v_uid) || ' 把群名改为「' || btrim(p_name) || '」');
  end if;
exception
  when check_violation then raise exception '群名称 1–20 字' using errcode = '23514';
end;
$$;

-- 设置 / 撤销管理员（群主，最多 5 人）
create function public.set_group_admin(p_group_id bigint, p_player_code text, p_admin boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_to uuid;
begin
  perform private.require_group_role(p_group_id, array['owner']);
  select id into v_to from public.profiles where player_code = p_player_code;
  perform 1 from public.chat_groups where id = p_group_id for update;
  if p_admin and (select count(*) from public.group_members where group_id = p_group_id and role = 'admin') >= 5 then
    raise exception '管理员最多 5 人' using errcode = '22023';
  end if;
  update public.group_members set role = case when p_admin then 'admin' else 'member' end
   where group_id = p_group_id and user_id = v_to and role <> 'owner';
  if not found then raise exception '成员不存在' using errcode = 'P0002'; end if;
end;
$$;

-- 移出成员：群主可移出任何人；管理员只能移出普通成员
create function public.remove_group_member(p_group_id bigint, p_player_code text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_me text; v_to uuid; v_role text;
begin
  v_me := private.require_group_role(p_group_id, array['owner', 'admin']);
  select id into v_to from public.profiles where player_code = p_player_code;
  v_role := private.group_role(p_group_id, v_to);
  if v_role is null then raise exception '成员不存在' using errcode = 'P0002'; end if;
  if v_role = 'owner' or (v_me = 'admin' and v_role <> 'member') then raise exception '没有权限移出这位成员' using errcode = '42501'; end if;
  delete from public.group_members where group_id = p_group_id and user_id = v_to;
  perform private.group_system_message(p_group_id, (select nickname from public.profiles where id = v_to) || ' 被移出了群聊');
end;
$$;

create function public.transfer_group_owner(p_group_id bigint, p_player_code text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_to uuid;
begin
  perform private.require_group_role(p_group_id, array['owner']);
  select id into v_to from public.profiles where player_code = p_player_code;
  if v_to = v_uid or private.group_role(p_group_id, v_to) is null then raise exception '只能转让给群里的其他成员' using errcode = '22023'; end if;
  update public.group_members set role = 'admin' where group_id = p_group_id and user_id = v_uid;
  update public.group_members set role = 'owner' where group_id = p_group_id and user_id = v_to;
  update public.chat_groups set owner_id = v_to where id = p_group_id;
  perform private.group_system_message(p_group_id, (select nickname from public.profiles where id = v_to) || ' 成为了新群主');
end;
$$;

-- 退出群聊；群主须先转让，群里只剩群主时退出 = 解散
create function public.leave_group(p_group_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_player(); v_role text;
begin
  v_role := private.require_group_role(p_group_id, array['owner', 'admin', 'member']);
  if v_role = 'owner' then
    if (select member_count from public.chat_groups where id = p_group_id) > 1 then
      raise exception '群主退出前要先转让群主' using errcode = '22023';
    end if;
    perform public.dissolve_group(p_group_id);
    return;
  end if;
  delete from public.group_members where group_id = p_group_id and user_id = v_uid;
  perform private.group_system_message(p_group_id, (select nickname from public.profiles where id = v_uid) || ' 退出了群聊');
end;
$$;

create function public.dissolve_group(p_group_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_group_role(p_group_id, array['owner']);
  perform private.group_system_message(p_group_id, '群主解散了群聊');
  update public.chat_groups set dissolved_at = now() where id = p_group_id;
  update public.group_invitations set status = 'cancelled', responded_at = now() where group_id = p_group_id and status = 'pending';
end;
$$;

create function public.set_group_muted(p_group_id bigint, p_muted boolean) returns void
language sql security definer set search_path = ''
as $$
  update public.group_members set muted = p_muted where group_id = p_group_id and user_id = auth.uid();
$$;

-- 聊天图片：只有能看到这条消息的人能拿到文件路径（网站再签一个限时链接）
create function public.chat_media_key(p_media_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.object_key from public.media m
   where m.id = p_media_id and m.purpose = 'chat' and m.deleted_at is null
     and (exists (select 1 from public.direct_messages d
                   join public.direct_conversation_members dm on dm.conversation_id = d.conversation_id and dm.user_id = auth.uid()
                  where d.media_id = m.id and d.recalled_at is null)
          or exists (select 1 from public.group_messages g
                      join public.group_members gm on gm.group_id = g.group_id and gm.user_id = auth.uid()
                     where g.media_id = m.id and g.recalled_at is null and g.deleted_by is null and g.id > gm.first_message_id)
          or private.is_admin());
$$;

-- 私信、群聊未读总数（导航红点用；免打扰的不计）
create function public.my_chat_unread() returns table (direct integer, groups integer)
language sql stable security definer set search_path = ''
as $$
  select
    (select coalesce(sum((select count(*) from public.direct_messages d
                           where d.conversation_id = m.conversation_id and d.id > greatest(m.last_read_message_id, m.cleared_before_id)
                             and d.sender_id <> auth.uid() and d.recalled_at is null)), 0)::integer
       from public.direct_conversation_members m where m.user_id = auth.uid() and not m.muted),
    (select coalesce(sum((select count(*) from public.group_messages x
                           where x.group_id = m.group_id and x.id > greatest(m.last_read_message_id, m.first_message_id)
                             and x.sender_id is distinct from auth.uid() and x.kind <> 'system' and x.recalled_at is null)), 0)::integer
       from public.group_members m join public.chat_groups g on g.id = m.group_id and g.dissolved_at is null
      where m.user_id = auth.uid() and not m.muted);
$$;

-- 群邀请进「好友通知」：重新定义列表、已读、未读数里的好友分组
create or replace function public.list_notifications(p_group text, p_after_at timestamptz default null, p_after_id bigint default null,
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
                   from public.friend_requests r where r.id = n.object_id)
              when n.kind = 'group_invite' then
                (select case when r.status = 'pending' and r.expires_at <= now() then 'expired' else r.status end
                   from public.group_invitations r where r.id = n.object_id) end
    from public.interaction_notifications n
   where n.recipient_id = auth.uid()
     and n.kind = any (case p_group when 'reply' then array['reply', 'mention']
                                    when 'like' then array['like', 'favorite']
                                    when 'friend' then array['friend_request', 'friend_accepted', 'new_follower', 'group_invite'] end)
     and (p_after_at is null or (n.updated_at, n.id) < (p_after_at, p_after_id))
   order by n.updated_at desc, n.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

create or replace function public.mark_notifications_read(p_group text) returns void
language sql security definer set search_path = ''
as $$
  update public.interaction_notifications set is_read = true
   where recipient_id = auth.uid() and not is_read
     and kind = any (case p_group when 'reply' then array['reply', 'mention']
                                  when 'like' then array['like', 'favorite']
                                  when 'friend' then array['friend_request', 'friend_accepted', 'new_follower', 'group_invite'] end);
$$;

create or replace function public.my_unread_counts()
returns table (reply integer, "like" integer, friend integer, system integer)
language sql stable security definer set search_path = ''
as $$
  select
    count(*) filter (where n.kind in ('reply', 'mention'))::integer,
    count(*) filter (where n.kind in ('like', 'favorite'))::integer,
    count(*) filter (where n.kind in ('friend_request', 'friend_accepted', 'new_follower', 'group_invite'))::integer,
    (select count(*) from private.my_system_notifications() s
      where not exists (select 1 from public.system_notification_reads r where r.notification_id = s.id and r.user_id = auth.uid()))::integer
    from public.interaction_notifications n
   where n.recipient_id = auth.uid() and not n.is_read;
$$;

-- 群邀请也按通知开关里的「好友」类过滤
create or replace function private.notify(p_recipient uuid, p_actor uuid, p_kind text, p_object_type text, p_object_id bigint,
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
     or (p_kind in ('friend_request', 'friend_accepted', 'new_follower', 'group_invite') and s.notify_friend is false) then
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

-- 定时：群邀请过期
create or replace function private.social_housekeeping() returns void
language sql security definer set search_path = ''
as $$
  update public.system_notifications set published_at = now()
   where published_at is null and revoked_at is null and publish_at <= now();
  update public.friend_requests set status = 'expired' where status = 'pending' and expires_at <= now();
  update public.group_invitations set status = 'expired' where status = 'pending' and expires_at <= now();
  delete from public.interaction_notifications where is_read and updated_at < now() - interval '180 days';
$$;

-- ============================================================
-- 函数执行权限
-- ============================================================
revoke execute on function private.push(uuid, text, jsonb), private.push_notification(), private.are_friends(uuid, uuid),
  private.bind_chat_media(uuid, uuid), private.user_brief(uuid), private.group_role(bigint, uuid),
  private.require_group_role(bigint, text[]), private.group_system_message(bigint, text), private.on_direct_message(),
  private.on_group_message(), private.count_group_member(), private.on_block_cancel_invites()
  from public, anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.open_direct_conversation(text)', 'public.send_direct_message(bigint, text, uuid)',
    'public.list_direct_conversations()', 'public.list_direct_messages(bigint, bigint, integer)',
    'public.get_direct_conversation(bigint)', 'public.mark_direct_read(bigint)', 'public.recall_direct_message(bigint)',
    'public.hide_direct_message(bigint)', 'public.clear_direct_conversation(bigint)', 'public.set_direct_muted(bigint, boolean)',
    'public.create_group(text, text[])', 'public.invite_to_group(bigint, text[])', 'public.respond_group_invitation(bigint, text)',
    'public.send_group_message(bigint, text, uuid)', 'public.list_my_groups()', 'public.get_group(bigint)',
    'public.list_group_members(bigint)', 'public.list_group_messages(bigint, bigint, integer)', 'public.mark_group_read(bigint)',
    'public.recall_group_message(bigint)', 'public.delete_group_message(bigint)', 'public.hide_group_message(bigint)',
    'public.update_group(bigint, text, uuid, boolean)', 'public.set_group_admin(bigint, text, boolean)',
    'public.remove_group_member(bigint, text)', 'public.transfer_group_owner(bigint, text)', 'public.leave_group(bigint)',
    'public.dissolve_group(bigint)', 'public.set_group_muted(bigint, boolean)', 'public.chat_media_key(uuid)',
    'public.my_chat_unread()']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
