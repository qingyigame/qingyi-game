-- 游戏运营后台（2026-12-10 站长要求）：后台记录每款游戏的运营后台链接、账号、密码、备注，
-- 只有完成两步验证的管理员能看，前台和玩家完全碰不到。

create table public.game_ops_links (
  game_id    bigint primary key references public.games (id),
  url        text not null check (url ~ '^https?://' and char_length(url) <= 500),
  account    text not null default '' check (char_length(account) <= 100),
  password   text not null default '' check (char_length(password) <= 200),
  note       text not null default '' check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.admin_users (user_id)
);

alter table public.game_ops_links enable row level security;
revoke all on public.game_ops_links from anon, authenticated;
grant select on public.game_ops_links to authenticated;
create policy game_ops_links_admin_read on public.game_ops_links for select to authenticated using (private.is_admin());

-- 保存（没有就新建，有就整条覆盖）。操作日志不记密码
create function public.admin_save_ops_link(p_game bigint, p_data jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  if not exists (select 1 from public.games where id = p_game and status <> 'deleted') then
    raise exception '游戏不存在' using errcode = 'P0002';
  end if;
  insert into public.game_ops_links (game_id, url, account, password, note, updated_by)
  values (p_game, btrim(coalesce(p_data ->> 'url', '')), btrim(coalesce(p_data ->> 'account', '')),
          coalesce(p_data ->> 'password', ''), btrim(coalesce(p_data ->> 'note', '')), v_admin)
  on conflict (game_id) do update set url = excluded.url, account = excluded.account, password = excluded.password,
    note = excluded.note, updated_at = now(), updated_by = v_admin;
  perform private.log_admin_action('ops_link.save', 'game', p_game::text, jsonb_build_object('url', p_data ->> 'url'));
exception
  when check_violation then raise exception '链接要以 http:// 或 https:// 开头，账号 ≤ 100 字，密码 ≤ 200 字，备注 ≤ 500 字' using errcode = '23514';
end;
$$;

create function public.admin_delete_ops_link(p_game bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  delete from public.game_ops_links where game_id = p_game;
  if not found then raise exception '没有这条记录' using errcode = 'P0002'; end if;
  perform private.log_admin_action('ops_link.delete', 'game', p_game::text);
end;
$$;

revoke execute on function public.admin_save_ops_link(bigint, jsonb), public.admin_delete_ops_link(bigint) from public, anon;
grant execute on function public.admin_save_ops_link(bigint, jsonb), public.admin_delete_ops_link(bigint) to authenticated;
