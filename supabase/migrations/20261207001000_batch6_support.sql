-- 第 6 批：客服与工单（5 张表）
-- 设计稿第 6 节；PRD 6.3；Q24–Q28、Q42。
-- 游客不开匿名登录：网站服务端生成随机令牌放进 httpOnly Cookie，数据库只存令牌的 SHA-256 哈希。
-- 游客的读写都走下面带 p_token 的函数（函数里先算哈希再比对），只能碰到自己令牌对应的会话。

-- ============================================================
-- 表
-- ============================================================
create table public.support_conversations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references auth.users (id) on delete cascade,
  guest_token_hash text check (guest_token_hash ~ '^[0-9a-f]{64}$'),
  guest_email      text check (guest_email is null or (char_length(guest_email) <= 254 and guest_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  status           text not null default 'open' check (status in ('open', 'closed')),
  last_message_at  timestamptz not null default now(),
  -- 实现用：双方各自读到哪条（后台未读、前台红点）
  user_last_read_id  bigint not null default 0,
  agent_last_read_id bigint not null default 0,
  created_at       timestamptz not null default now(),
  constraint support_conversations_owner check (
    (user_id is not null and guest_token_hash is null)
    or (user_id is null and guest_token_hash is not null and guest_email is not null))
);
-- 每个玩家、每个游客令牌同时只有 1 个进行中的会话
create unique index support_conversations_user_open on public.support_conversations (user_id) where status = 'open' and user_id is not null;
create unique index support_conversations_guest_open on public.support_conversations (guest_token_hash) where status = 'open' and guest_token_hash is not null;
create index support_conversations_user_idx on public.support_conversations (user_id, last_message_at desc);
create index support_conversations_guest_idx on public.support_conversations (guest_token_hash, created_at desc);
create index support_conversations_recent_idx on public.support_conversations (status, last_message_at desc);

create table public.support_messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.support_conversations (id) on delete cascade,
  sender_type     text not null check (sender_type in ('user', 'guest', 'agent', 'system')),
  agent_id        uuid references auth.users (id),
  body            text not null default '' check (char_length(body) <= 1000),
  media_id        uuid references public.media (id),
  created_at      timestamptz not null default now(),
  constraint support_messages_agent check ((sender_type = 'agent') = (agent_id is not null)),
  constraint support_messages_not_empty check (body <> '' or media_id is not null)
);
create index support_messages_conv_idx on public.support_messages (conversation_id, id);

create table public.support_tickets (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.support_conversations (id) on delete cascade,
  status          text not null default 'open' check (status in ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')),
  subject         text not null check (char_length(subject) <= 60),
  contact_email   text check (contact_email is null or char_length(contact_email) <= 254),
  resolved_at     timestamptz,
  closed_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index support_tickets_status_idx on public.support_tickets (status, updated_at desc);
-- 每个会话同时只有 1 张没关闭的工单
create unique index support_tickets_one_active on public.support_tickets (conversation_id) where status <> 'closed';

create table public.support_ticket_events (
  id          bigint generated always as identity primary key,
  ticket_id   bigint not null references public.support_tickets (id) on delete cascade,
  from_status text,
  to_status   text not null,
  actor_type  text not null check (actor_type in ('user', 'guest', 'agent', 'system')),
  actor_id    uuid references auth.users (id),
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now()
);
create index support_ticket_events_ticket_idx on public.support_ticket_events (ticket_id, id);
create trigger support_ticket_events_append_only before update on public.support_ticket_events
  for each row execute function private.forbid_change();

create table public.support_agent_presence (
  admin_id          uuid primary key references auth.users (id) on delete cascade,
  status            text not null default 'offline' check (status in ('online', 'away', 'offline')),
  last_heartbeat_at timestamptz not null default now()
);

-- ============================================================
-- 权限：全部只走函数；管理员可直接读（后台统计用）
-- ============================================================
revoke all on public.support_conversations, public.support_messages, public.support_tickets,
  public.support_ticket_events, public.support_agent_presence from anon, authenticated;
alter table public.support_conversations  enable row level security;
alter table public.support_messages       enable row level security;
alter table public.support_tickets        enable row level security;
alter table public.support_ticket_events  enable row level security;
alter table public.support_agent_presence enable row level security;
grant select on public.support_tickets, public.support_ticket_events to authenticated;
create policy support_tickets_admin on public.support_tickets for select to authenticated using (private.is_admin());
create policy support_ticket_events_admin on public.support_ticket_events for select to authenticated using (private.is_admin());

-- ============================================================
-- 内部函数
-- ============================================================
create function private.support_token_hash(p_token text) returns text
language plpgsql immutable set search_path = ''
as $$
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,128}$' then
    raise exception '游客凭证无效，请刷新页面' using errcode = '42501';
  end if;
  return encode(pg_catalog.sha256(convert_to(p_token, 'UTF8')), 'hex');
end;
$$;

-- 有客服在线：状态 online 且 2 分钟内有心跳
create function private.agent_online() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.support_agent_presence p
                   join public.admin_users a on a.user_id = p.admin_id and a.disabled_at is null
                  where p.status = 'online' and p.last_heartbeat_at > now() - interval '2 minutes');
$$;

create function private.ticket_event(p_ticket bigint, p_from text, p_to text, p_actor_type text, p_actor uuid, p_note text)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.support_ticket_events (ticket_id, from_status, to_status, actor_type, actor_id, note)
  values (p_ticket, p_from, p_to, p_actor_type, p_actor, nullif(left(btrim(coalesce(p_note, '')), 500), ''));
$$;

-- 给所有启用的管理员推一下（后台工作台刷新）
create function private.push_agents(p_payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare a uuid;
begin
  for a in select user_id from public.admin_users where disabled_at is null loop
    perform private.push(a, 'support', p_payload);
  end loop;
end;
$$;

-- 玩家或游客发来一条消息：写消息、处理工单（Q26）、推给客服
create function private.support_customer_message(p_conv uuid, p_sender text, p_body text, p_media uuid)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_body   text := btrim(coalesce(p_body, ''));
  v_conv   public.support_conversations;
  v_ticket public.support_tickets;
  v_id     bigint;
  v_email  text;
begin
  if char_length(v_body) > 1000 then raise exception '消息不能超过 1000 字' using errcode = '22023'; end if;
  if v_body = '' and p_media is null then raise exception '写点什么吧' using errcode = '22023'; end if;
  select * into v_conv from public.support_conversations where id = p_conv for update;
  -- 防刷：每个会话每分钟最多 20 条
  if (select count(*) from public.support_messages
       where conversation_id = p_conv and sender_type in ('user', 'guest') and created_at > now() - interval '1 minute') >= 20 then
    raise exception '发送太频繁，请稍后再试' using errcode = 'P0001';
  end if;
  if p_media is not null then
    update public.media set bound_at = now()
     where id = p_media and purpose = 'support' and deleted_at is null and bound_at is null
       and (uploader_id is not distinct from v_conv.user_id);
    if not found then raise exception '图片无效' using errcode = '22023'; end if;
  end if;

  insert into public.support_messages (conversation_id, sender_type, body, media_id)
  values (p_conv, p_sender, v_body, p_media) returning id into v_id;
  update public.support_conversations set last_message_at = now(), user_last_read_id = v_id where id = p_conv;

  select * into v_ticket from public.support_tickets where conversation_id = p_conv and status <> 'closed';
  if found then
    if v_ticket.status in ('resolved', 'waiting_user') then
      -- resolved 后 7 天内回复 → 重开；等用户回复 → 用户回了，回到待处理
      update public.support_tickets set status = 'open', resolved_at = null, updated_at = now() where id = v_ticket.id;
      perform private.ticket_event(v_ticket.id, v_ticket.status, 'open', p_sender, v_conv.user_id,
                                   case v_ticket.status when 'resolved' then '用户回复，工单重开' else '用户已回复' end);
    else
      update public.support_tickets set updated_at = now() where id = v_ticket.id;
    end if;
  elsif not private.agent_online() then
    -- 客服不在线：留言转工单（closed 之后再留言也会走到这里，新建一张）
    if v_conv.user_id is not null then
      select u.email into v_email from auth.users u where u.id = v_conv.user_id;
    else
      v_email := v_conv.guest_email;
    end if;
    insert into public.support_tickets (conversation_id, subject, contact_email)
    values (p_conv, left(coalesce(nullif(regexp_replace(v_body, '\s+', ' ', 'g'), ''), '[图片]'), 60), v_email)
    returning * into v_ticket;
    perform private.ticket_event(v_ticket.id, null, 'open', 'system', null, '客服不在线，留言自动转为工单');
    insert into public.support_messages (conversation_id, sender_type, body)
    values (p_conv, 'system', '客服暂时不在线，你的留言已转为工单（编号 ' || v_ticket.id || '），我们会尽快回复。');
  end if;

  perform private.push_agents(jsonb_build_object('conversation_id', p_conv));
  return v_id;
end;
$$;

-- 客服回复后推给玩家（游客靠轮询）
create function private.push_support_reply() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_user uuid;
begin
  if new.sender_type in ('agent', 'system') then
    select user_id into v_user from public.support_conversations where id = new.conversation_id;
    perform private.push(v_user, 'support', jsonb_build_object('conversation_id', new.conversation_id));
  end if;
  return null;
end;
$$;
create trigger support_messages_push after insert on public.support_messages
  for each row execute function private.push_support_reply();

create function private.support_messages_json(p_conv uuid, p_after bigint, p_limit integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x.id), '[]'::jsonb) from (
    select m.id, m.sender_type, m.body, m.media_id, m.created_at,
           case when m.sender_type = 'agent' then '青衣客服' end as agent_name
      from public.support_messages m
     where m.conversation_id = p_conv and m.id > coalesce(p_after, 0)
     order by m.id
     limit least(greatest(coalesce(p_limit, 200), 1), 500)) x;
$$;

create function private.support_state_json(p_conv public.support_conversations) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_conv.id, 'status', p_conv.status, 'created_at', p_conv.created_at,
    'last_message_at', p_conv.last_message_at, 'guest_email', p_conv.guest_email,
    'agent_online', private.agent_online(),
    'ticket', (select jsonb_build_object('id', t.id, 'status', t.status)
                 from public.support_tickets t where t.conversation_id = p_conv.id order by t.id desc limit 1));
$$;

-- ============================================================
-- 玩家（已登录；封禁期间按 Q28 以游客身份联系）
-- ============================================================
create function private.require_support_user() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  if private.is_banned(v_uid) then
    raise exception '账号封禁期间请以游客身份联系客服' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- 当前进行中的会话（没有就返回 null，发第一条消息时再建）
create function public.support_current() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when c.id is null then jsonb_build_object('id', null, 'agent_online', private.agent_online())
              else private.support_state_json(c) end
    from (select private.require_support_user() as uid) u
    left join public.support_conversations c on c.user_id = u.uid and c.status = 'open';
$$;

create function public.support_send(p_body text default '', p_media_id uuid default null) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_support_user(); v_conv uuid;
begin
  select id into v_conv from public.support_conversations where user_id = v_uid and status = 'open';
  if v_conv is null then
    insert into public.support_conversations (user_id) values (v_uid) returning id into v_conv;
  end if;
  return private.support_customer_message(v_conv, 'user', p_body, p_media_id);
end;
$$;

-- 自己的全部历史会话
create function public.support_my_conversations()
returns table (id uuid, status text, created_at timestamptz, last_message_at timestamptz, preview text, ticket_status text, unread integer)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.status, c.created_at, c.last_message_at,
         (select coalesce(nullif(m.body, ''), '[图片]') from public.support_messages m
           where m.conversation_id = c.id order by m.id desc limit 1),
         (select t.status from public.support_tickets t where t.conversation_id = c.id order by t.id desc limit 1),
         (select count(*)::integer from public.support_messages m
           where m.conversation_id = c.id and m.id > c.user_last_read_id and m.sender_type in ('agent', 'system'))
    from public.support_conversations c
   where c.user_id = private.require_support_user()
   order by c.last_message_at desc
   limit 50;
$$;

create function public.support_get(p_conversation_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select private.support_state_json(c) || jsonb_build_object('messages', private.support_messages_json(c.id, 0, 500))
    from public.support_conversations c
   where c.id = p_conversation_id and c.user_id = private.require_support_user();
$$;

create function public.support_mark_read(p_conversation_id uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.support_conversations c
     set user_last_read_id = coalesce((select max(m.id) from public.support_messages m where m.conversation_id = c.id), 0)
   where c.id = p_conversation_id and c.user_id = private.require_support_user();
$$;

-- 客服回复未读数（导航红点）
create function public.support_unread() returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum((select count(*) from public.support_messages m
                        where m.conversation_id = c.id and m.id > c.user_last_read_id
                          and m.sender_type in ('agent', 'system'))), 0)::integer
    from public.support_conversations c
   where c.user_id = auth.uid();
$$;

-- 玩家自己结束会话（下次留言开新会话）
create function public.support_close() returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_support_user();
begin
  update public.support_conversations set status = 'closed' where user_id = v_uid and status = 'open';
end;
$$;

-- 游客登录后把当前游客会话并到自己账号（填 user_id、清令牌）
create function public.support_claim_guest(p_token text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := private.require_support_user();
  v_hash text := private.support_token_hash(p_token);
  v_conv public.support_conversations;
begin
  select * into v_conv from public.support_conversations
   where guest_token_hash = v_hash order by created_at desc limit 1 for update;
  if not found then return null; end if;
  -- 已有进行中的账号会话：游客会话作为历史并入，状态改为已结束
  update public.support_conversations
     set user_id = v_uid, guest_token_hash = null,
         status = case when exists (select 1 from public.support_conversations x
                                     where x.user_id = v_uid and x.status = 'open') then 'closed' else status end
   where guest_token_hash = v_hash;
  return v_conv.id;
end;
$$;

-- ============================================================
-- 游客（网站服务端拿 Cookie 里的令牌来调用）
-- ============================================================
create function public.guest_support_state(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select private.support_state_json(c) || jsonb_build_object('messages', private.support_messages_json(c.id, 0, 500))
       from public.support_conversations c
      where c.guest_token_hash = private.support_token_hash(p_token)
      order by c.created_at desc limit 1),
    jsonb_build_object('id', null, 'agent_online', private.agent_online()));
$$;

-- 轮询新消息：只取 p_after_id 之后的
create function public.guest_support_poll(p_token text, p_after_id bigint) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('status', c.status, 'agent_online', private.agent_online(),
                               'messages', private.support_messages_json(c.id, p_after_id, 200))
       from public.support_conversations c
      where c.guest_token_hash = private.support_token_hash(p_token)
      order by c.created_at desc limit 1),
    jsonb_build_object('status', null, 'agent_online', private.agent_online(), 'messages', '[]'::jsonb));
$$;

-- 游客发消息：第一次要带邮箱（之后可不带）
create function public.guest_support_send(p_token text, p_email text, p_body text default '', p_media_id uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash  text := private.support_token_hash(p_token);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_conv  uuid;
begin
  select id into v_conv from public.support_conversations where guest_token_hash = v_hash and status = 'open';
  if v_conv is null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
      raise exception '请填写正确的联系邮箱' using errcode = '22023';
    end if;
    -- 防刷：全站每小时最多新建 100 个游客会话
    if (select count(*) from public.support_conversations
         where user_id is null and created_at > now() - interval '1 hour') >= 100 then
      raise exception '客服留言太多，请稍后再试' using errcode = 'P0001';
    end if;
    insert into public.support_conversations (guest_token_hash, guest_email) values (v_hash, v_email) returning id into v_conv;
  elsif v_email <> '' then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
      raise exception '请填写正确的联系邮箱' using errcode = '22023';
    end if;
    update public.support_conversations set guest_email = v_email where id = v_conv;
    update public.support_tickets set contact_email = v_email where conversation_id = v_conv and status <> 'closed';
  end if;
  return private.support_customer_message(v_conv, 'guest', p_body, p_media_id);
end;
$$;

-- 游客登记一张客服图片（上传人为空）：必须已有会话；全站每小时最多 200 张
create function public.guest_register_support_upload(p_token text, p_object_key text, p_mime text, p_bytes integer)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.support_conversations
                  where guest_token_hash = private.support_token_hash(p_token) and status = 'open') then
    raise exception '请先发一条文字留言（含邮箱）再发图片' using errcode = '22023';
  end if;
  if p_bytes is null or p_bytes <= 0 or p_bytes > 5242880 then raise exception '图片太大' using errcode = '22023'; end if;
  if (select count(*) from public.media where purpose = 'support' and uploader_id is null
       and created_at > now() - interval '1 hour') >= 200 then
    raise exception '上传太频繁，请稍后再试' using errcode = 'P0001';
  end if;
  insert into public.media (object_key, bucket, purpose, mime, uploader_id, bytes)
  values (p_object_key, 'private', 'support', p_mime, null, p_bytes)
  returning id into v_id;
  return v_id;
end;
$$;

-- 客服图片读取：会话主人、带对的游客令牌、或管理员
create function public.support_media_key(p_media_id uuid, p_token text default null) returns text
language sql stable security definer set search_path = ''
as $$
  select m.object_key
    from public.media m
    join public.support_messages s on s.media_id = m.id
    join public.support_conversations c on c.id = s.conversation_id
   where m.id = p_media_id and m.purpose = 'support' and m.deleted_at is null
     and ((auth.uid() is not null and c.user_id = auth.uid())
          or (p_token is not null and p_token ~ '^[A-Za-z0-9_-]{32,128}$'
              and c.guest_token_hash = private.support_token_hash(p_token))
          or private.is_admin())
   limit 1;
$$;

-- ============================================================
-- 客服后台（管理员 + 两步验证）
-- ============================================================
-- 心跳：后台每 30 秒一次；status 传 online / away / offline
create function public.admin_support_heartbeat(p_status text default 'online') returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_admin();
begin
  if p_status not in ('online', 'away', 'offline') then raise exception '状态无效' using errcode = '22023'; end if;
  insert into public.support_agent_presence (admin_id, status, last_heartbeat_at) values (v_uid, p_status, now())
  on conflict (admin_id) do update set status = excluded.status, last_heartbeat_at = now();
  return jsonb_build_object('status', p_status, 'agent_online', private.agent_online());
end;
$$;

create function public.admin_support_presence()
returns table (admin_id uuid, status text, last_heartbeat_at timestamptz, effective_status text)
language sql stable security definer set search_path = ''
as $$
  select p.admin_id, p.status, p.last_heartbeat_at,
         case when p.last_heartbeat_at <= now() - interval '2 minutes' then 'offline' else p.status end
    from public.support_agent_presence p
   where private.require_admin() is not null;
$$;

-- 会话列表：p_filter = open 进行中 / unread 有未读 / closed 已结束 / all
create function public.admin_support_conversations(p_filter text default 'open', p_limit integer default 50,
                                                   p_before timestamptz default null)
returns table (id uuid, status text, user_id uuid, user_brief jsonb, guest_email text, last_message_at timestamptz,
               created_at timestamptz, preview text, unread integer, ticket_id bigint, ticket_status text)
language sql stable security definer set search_path = ''
as $$
  select * from (
    select c.id, c.status, c.user_id, case when c.user_id is not null then private.user_brief(c.user_id) end as user_brief,
           c.guest_email, c.last_message_at, c.created_at,
           (select coalesce(nullif(m.body, ''), '[图片]') from public.support_messages m
             where m.conversation_id = c.id and m.sender_type <> 'system' order by m.id desc limit 1) as preview,
           (select count(*)::integer from public.support_messages m
             where m.conversation_id = c.id and m.id > c.agent_last_read_id and m.sender_type in ('user', 'guest')) as unread,
           lt.id as ticket_id, lt.status as ticket_status
      from public.support_conversations c
      left join lateral (select t.id, t.status from public.support_tickets t
                          where t.conversation_id = c.id order by t.id desc limit 1) lt on true
     where private.require_admin() is not null
       and (p_filter in ('all', 'unread') or c.status = p_filter)
       and (p_before is null or c.last_message_at < p_before)
  ) x
  where p_filter <> 'unread' or x.unread > 0
  order by x.last_message_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create function public.admin_support_get(p_conversation_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select private.support_state_json(c)
         || jsonb_build_object(
              'user', case when c.user_id is not null then private.user_brief(c.user_id) end,
              'user_email', (select u.email from auth.users u where u.id = c.user_id),
              'messages', private.support_messages_json(c.id, 0, 500),
              'tickets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'status', t.status, 'subject', t.subject,
                                                                       'created_at', t.created_at) order by t.id desc), '[]')
                            from public.support_tickets t where t.conversation_id = c.id))
    from public.support_conversations c
   where c.id = p_conversation_id and private.require_admin() is not null;
$$;

create function public.admin_support_mark_read(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  update public.support_conversations c
     set agent_last_read_id = coalesce((select max(m.id) from public.support_messages m where m.conversation_id = c.id), 0)
   where c.id = p_conversation_id;
end;
$$;

-- 客服回复：有进行中的工单且是 open，自动改为 in_progress
create function public.admin_support_reply(p_conversation_id uuid, p_body text default '', p_media_id uuid default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := private.require_admin();
  v_body text := btrim(coalesce(p_body, ''));
  v_id   bigint;
  v_t    public.support_tickets;
begin
  if char_length(v_body) > 1000 then raise exception '消息不能超过 1000 字' using errcode = '22023'; end if;
  if v_body = '' and p_media_id is null then raise exception '写点什么吧' using errcode = '22023'; end if;
  if not exists (select 1 from public.support_conversations where id = p_conversation_id) then
    raise exception '会话不存在' using errcode = 'P0002';
  end if;
  if p_media_id is not null then
    update public.media set bound_at = now()
     where id = p_media_id and purpose = 'support' and uploader_id = v_uid and deleted_at is null and bound_at is null;
    if not found then raise exception '图片无效' using errcode = '22023'; end if;
  end if;
  insert into public.support_messages (conversation_id, sender_type, agent_id, body, media_id)
  values (p_conversation_id, 'agent', v_uid, v_body, p_media_id) returning id into v_id;
  update public.support_conversations
     set last_message_at = now(), agent_last_read_id = v_id, status = 'open'
   where id = p_conversation_id;
  select * into v_t from public.support_tickets where conversation_id = p_conversation_id and status <> 'closed';
  if found then
    if v_t.status = 'open' then
      update public.support_tickets set status = 'in_progress', updated_at = now() where id = v_t.id;
      perform private.ticket_event(v_t.id, 'open', 'in_progress', 'agent', v_uid, '客服已回复');
    else
      update public.support_tickets set updated_at = now() where id = v_t.id;
    end if;
    -- TODO（Q27）：离线工单有新回复时给 contact_email 发邮件，等 Brevo SMTP 接好后由网站服务端发送
  end if;
  perform private.push_agents(jsonb_build_object('conversation_id', p_conversation_id));
  return v_id;
end;
$$;

-- 把在线会话手动转成工单（例如需要后续跟进）
create function public.admin_support_open_ticket(p_conversation_id uuid, p_subject text default null) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_c   public.support_conversations;
  v_id  bigint;
begin
  select * into v_c from public.support_conversations where id = p_conversation_id;
  if not found then raise exception '会话不存在' using errcode = 'P0002'; end if;
  select id into v_id from public.support_tickets where conversation_id = p_conversation_id and status <> 'closed';
  if v_id is not null then return v_id; end if;
  insert into public.support_tickets (conversation_id, status, subject, contact_email)
  values (p_conversation_id, 'in_progress',
          left(coalesce(nullif(btrim(p_subject), ''),
                        (select nullif(regexp_replace(m.body, '\s+', ' ', 'g'), '') from public.support_messages m
                          where m.conversation_id = p_conversation_id and m.sender_type in ('user', 'guest')
                          order by m.id limit 1),
                        '客服会话'), 60),
          coalesce(v_c.guest_email, (select u.email from auth.users u where u.id = v_c.user_id)))
  returning id into v_id;
  perform private.ticket_event(v_id, null, 'in_progress', 'agent', v_uid, '客服手动建单');
  perform private.log_admin_action('support_ticket.create', 'support_ticket', v_id::text, null);
  return v_id;
end;
$$;

-- 改工单状态（可附备注）
create function public.admin_set_ticket_status(p_ticket_id bigint, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_t   public.support_tickets;
begin
  if p_status not in ('open', 'in_progress', 'waiting_user', 'resolved', 'closed') then
    raise exception '状态无效' using errcode = '22023';
  end if;
  select * into v_t from public.support_tickets where id = p_ticket_id for update;
  if not found then raise exception '工单不存在' using errcode = 'P0002'; end if;
  if v_t.status = 'closed' then raise exception '工单已关闭，玩家再留言会新建工单' using errcode = 'P0001'; end if;
  if v_t.status = p_status then
    if nullif(btrim(coalesce(p_note, '')), '') is not null then
      perform private.ticket_event(v_t.id, v_t.status, p_status, 'agent', v_uid, p_note);
    end if;
    return;
  end if;
  update public.support_tickets
     set status = p_status, updated_at = now(),
         resolved_at = case when p_status = 'resolved' then now() when p_status = 'closed' then resolved_at end,
         closed_at = case when p_status = 'closed' then now() end
   where id = v_t.id;
  perform private.ticket_event(v_t.id, v_t.status, p_status, 'agent', v_uid, p_note);
  if p_status in ('resolved', 'closed') then
    insert into public.support_messages (conversation_id, sender_type, body)
    values (v_t.conversation_id, 'system',
            case p_status when 'resolved' then '工单 ' || v_t.id || ' 已标记为解决。7 天内回复可重新打开。'
                          else '工单 ' || v_t.id || ' 已关闭。如还有问题，直接留言即可。' end);
  end if;
  perform private.log_admin_action('support_ticket.status', 'support_ticket', v_t.id::text,
                                   jsonb_build_object('from', v_t.status, 'to', p_status));
end;
$$;

create function public.admin_close_support_conversation(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  update public.support_conversations set status = 'closed' where id = p_conversation_id and status = 'open';
  if found then
    insert into public.support_messages (conversation_id, sender_type, body)
    values (p_conversation_id, 'system', '本次会话已结束。如还有问题，直接留言即可。');
  end if;
end;
$$;

-- 工单列表：p_status 为 null 时列出没关闭的
create function public.admin_list_tickets(p_status text default null, p_limit integer default 50, p_before timestamptz default null)
returns table (id bigint, conversation_id uuid, status text, subject text, contact_email text, created_at timestamptz,
               updated_at timestamptz, resolved_at timestamptz, closed_at timestamptz, is_guest boolean, user_brief jsonb)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.conversation_id, t.status, t.subject, t.contact_email, t.created_at, t.updated_at, t.resolved_at, t.closed_at,
         c.user_id is null, case when c.user_id is not null then private.user_brief(c.user_id) end
    from public.support_tickets t
    join public.support_conversations c on c.id = t.conversation_id
   where private.require_admin() is not null
     and (case when p_status is null then t.status <> 'closed' else t.status = p_status end)
     and (p_before is null or t.updated_at < p_before)
   order by t.updated_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create function public.admin_ticket_events(p_ticket_id bigint)
returns table (id bigint, from_status text, to_status text, actor_type text, note text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.from_status, e.to_status, e.actor_type, e.note, e.created_at
    from public.support_ticket_events e
   where e.ticket_id = p_ticket_id and private.require_admin() is not null
   order by e.id;
$$;

-- 后台首页 / 导航数字
create function public.admin_support_counts() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'unread_conversations', (select count(*) from public.support_conversations c
                              where exists (select 1 from public.support_messages m where m.conversation_id = c.id
                                              and m.id > c.agent_last_read_id and m.sender_type in ('user', 'guest'))),
    'open_tickets', (select count(*) from public.support_tickets where status in ('open', 'in_progress', 'waiting_user')),
    'new_tickets', (select count(*) from public.support_tickets where status = 'open'))
  where private.require_admin() is not null;
$$;

-- ============================================================
-- 定时清理（每 5 分钟）：resolved 满 7 天自动关闭；游客会话最后消息 90 天后删除
-- ============================================================
create function private.support_housekeeping() returns void
language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in update public.support_tickets set status = 'closed', closed_at = now(), updated_at = now()
            where status = 'resolved' and resolved_at <= now() - interval '7 days'
            returning id, conversation_id loop
    perform private.ticket_event(r.id, 'resolved', 'closed', 'system', null, '解决后 7 天无回复，自动关闭');
  end loop;
  -- 游客会话：先把图片标记删除（R2 文件由清理任务删），再删会话（消息、工单随之删除）
  update public.media m set deleted_at = now()
    from public.support_messages s join public.support_conversations c on c.id = s.conversation_id
   where s.media_id = m.id and c.user_id is null and c.last_message_at < now() - interval '90 days' and m.deleted_at is null;
  update public.support_messages s set media_id = null
    from public.support_conversations c
   where c.id = s.conversation_id and c.user_id is null and c.last_message_at < now() - interval '90 days' and s.media_id is not null;
  delete from public.support_conversations where user_id is null and last_message_at < now() - interval '90 days';
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('support-housekeeping', '*/5 * * * *', 'select private.support_housekeeping()');
  end if;
end;
$$;

-- ============================================================
-- 函数执行权限
-- ============================================================
revoke execute on function private.support_token_hash(text), private.agent_online(),
  private.ticket_event(bigint, text, text, text, uuid, text), private.push_agents(jsonb),
  private.support_customer_message(uuid, text, text, uuid), private.push_support_reply(),
  private.support_messages_json(uuid, bigint, integer), private.support_state_json(public.support_conversations),
  private.require_support_user(), private.support_housekeeping()
  from public, anon, authenticated;

do $$
declare f text;
begin
  -- 已登录玩家
  foreach f in array array[
    'public.support_current()', 'public.support_send(text, uuid)', 'public.support_my_conversations()',
    'public.support_get(uuid)', 'public.support_mark_read(uuid)', 'public.support_unread()', 'public.support_close()',
    'public.support_claim_guest(text)',
    -- 管理员（函数里再校验管理员 + 两步验证）
    'public.admin_support_heartbeat(text)', 'public.admin_support_presence()',
    'public.admin_support_conversations(text, integer, timestamptz)', 'public.admin_support_get(uuid)',
    'public.admin_support_mark_read(uuid)', 'public.admin_support_reply(uuid, text, uuid)',
    'public.admin_support_open_ticket(uuid, text)', 'public.admin_set_ticket_status(bigint, text, text)',
    'public.admin_close_support_conversation(uuid)', 'public.admin_list_tickets(text, integer, timestamptz)',
    'public.admin_ticket_events(bigint)', 'public.admin_support_counts()']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- 游客（未登录也能调；全靠令牌哈希限定范围）
  foreach f in array array[
    'public.guest_support_state(text)', 'public.guest_support_poll(text, bigint)',
    'public.guest_support_send(text, text, text, uuid)', 'public.guest_register_support_upload(text, text, text, integer)',
    'public.support_media_key(uuid, text)']
  loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;
