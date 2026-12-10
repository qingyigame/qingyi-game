-- 系统通知也实时推一下，让「消息」红点马上出现（2026-12-10 设计 realtime-refresh）
-- 定时发布的（published_at 为空）到点时不推，玩家切回页面或换页时红点出现

-- 发给全体：给每个玩家推。shortcut: 逐个推，玩家上千后改成公共频道
create function private.push_system_notification_all() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare u uuid;
begin
  if new.audience = 'all' and new.published_at is not null then
    for u in select id from public.profiles where deleted_at is null loop
      perform private.push(u, 'notify', jsonb_build_object('kind', 'system'));
    end loop;
  end if;
  return null;
end;
$$;
create trigger system_notifications_push after insert on public.system_notifications
  for each row execute function private.push_system_notification_all();

-- 发给指定玩家：每写一个收件人就推给他
create function private.push_system_notification_target() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.system_notifications s where s.id = new.notification_id and s.published_at is not null) then
    perform private.push(new.user_id, 'notify', jsonb_build_object('kind', 'system'));
  end if;
  return null;
end;
$$;
create trigger system_notification_targets_push after insert on public.system_notification_targets
  for each row execute function private.push_system_notification_target();

revoke execute on function private.push_system_notification_all(), private.push_system_notification_target() from public;
