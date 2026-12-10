-- 兑换码（2026-12-10 设计）：后台录入，游戏详情页「兑换码」标签页只显示当前可用的码。

create table public.redeem_codes (
  id          bigint generated always as identity primary key,
  game_id     bigint not null references public.games (id),
  code        text not null check (char_length(code) between 1 and 100),
  reward      text not null default '' check (char_length(reward) <= 100),
  expires_at  timestamptz,                       -- 不填 = 长期有效
  is_visible  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references public.admin_users (user_id),
  deleted_at  timestamptz
);
-- 同一款游戏下，未删除的码不能重复
create unique index redeem_codes_game_code on public.redeem_codes (game_id, code) where deleted_at is null;
create index redeem_codes_game_idx on public.redeem_codes (game_id, expires_at) where deleted_at is null;

alter table public.redeem_codes enable row level security;
revoke all on public.redeem_codes from anon, authenticated;
grant select (id, game_id, code, reward, expires_at, is_visible, created_at, updated_at, deleted_at)
  on public.redeem_codes to anon, authenticated;
-- 前台只看到：已上架、未删除、未过期、所属游戏已上架的码；管理员看到全部
create policy redeem_codes_read on public.redeem_codes for select to anon, authenticated
  using ((is_visible and deleted_at is null and (expires_at is null or expires_at > now())
          and exists (select 1 from public.games g where g.id = game_id and g.status = 'published'))
         or private.is_admin());

-- 新建（p_id 为 null）或修改（整条覆盖）一个兑换码。返回 id
create function public.admin_save_redeem_code(p_id bigint, p_data jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_id bigint;
  v_game bigint := nullif(p_data ->> 'game_id', '')::bigint;
  v_code text := btrim(coalesce(p_data ->> 'code', ''));
begin
  if not exists (select 1 from public.games where id = v_game and status <> 'deleted') then
    raise exception '游戏不存在' using errcode = 'P0002';
  end if;
  if p_id is null then
    insert into public.redeem_codes (game_id, code, reward, expires_at, is_visible, created_by)
    values (v_game, v_code, btrim(coalesce(p_data ->> 'reward', '')),
            nullif(p_data ->> 'expires_at', '')::timestamptz,
            coalesce((p_data ->> 'is_visible')::boolean, false), v_admin)
    returning id into v_id;
  else
    update public.redeem_codes c set
      game_id = v_game, code = v_code, reward = btrim(coalesce(p_data ->> 'reward', '')),
      expires_at = nullif(p_data ->> 'expires_at', '')::timestamptz,
      is_visible = coalesce((p_data ->> 'is_visible')::boolean, false), updated_at = now()
    where c.id = p_id and c.deleted_at is null returning c.id into v_id;
    if v_id is null then raise exception '兑换码不存在' using errcode = 'P0002'; end if;
  end if;
  perform private.log_admin_action('redeem_code.save', 'redeem_code', v_id::text, jsonb_build_object('code', v_code));
  return v_id;
exception
  when unique_violation then raise exception '这款游戏已经有这个兑换码了' using errcode = '23505';
  when check_violation then raise exception '兑换码资料不符合要求：%', sqlerrm using errcode = '23514';
end;
$$;

create function public.admin_delete_redeem_code(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_admin uuid := private.require_admin();
begin
  update public.redeem_codes set deleted_at = now(), is_visible = false where id = p_id and deleted_at is null;
  if not found then raise exception '兑换码不存在' using errcode = 'P0002'; end if;
  perform private.log_admin_action('redeem_code.delete', 'redeem_code', p_id::text);
end;
$$;

revoke execute on function public.admin_save_redeem_code(bigint, jsonb), public.admin_delete_redeem_code(bigint) from public, anon;
grant execute on function public.admin_save_redeem_code(bigint, jsonb), public.admin_delete_redeem_code(bigint) to authenticated;
