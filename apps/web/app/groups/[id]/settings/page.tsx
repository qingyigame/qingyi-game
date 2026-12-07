import { notFound, redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { briefAvatar, type Brief } from "@/lib/chat";
import { listRelations } from "@/lib/social";
import { groupAction, inviteToGroup } from "@/lib/chat-actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";

type Group = { id: number; name: string; member_count: number; allow_member_invite: boolean; my_role: string; muted: boolean };
type Member = { member: Brief; role: string };
const ROLE: Record<string, string> = { owner: "群主", admin: "管理员", member: "" };

function Op({ id, op, code, label, confirm, cls = "text-slate-500 hover:text-blue-600" }: {
  id: number; op: string; code?: string; label: string; confirm?: boolean; cls?: string;
}) {
  return (
    <form action={groupAction} className="inline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      {code && <input type="hidden" name="code" value={code} />}
      <button className={`text-xs ${cls}`} title={confirm ? "此操作会立即生效" : undefined}>{label}</button>
    </form>
  );
}

export default async function GroupSettings({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id: raw } = await params;
  const sp = await searchParams;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const user = await getCurrentUser();
  if (!user?.profile) redirect(`/login?next=/groups/${id}/settings`);
  const supabase = await createClient();
  const [{ data: gd }, { data: md }] = await Promise.all([
    supabase.rpc("get_group", { p_group_id: id }),
    supabase.rpc("list_group_members", { p_group_id: id }),
  ]);
  const g = (gd as Group[] | null)?.[0];
  if (!g) notFound();
  const members = (md ?? []) as Member[];
  const inGroup = new Set(members.map((m) => m.member.player_code));
  const canInvite = g.my_role !== "member" || g.allow_member_invite;
  const { users: friends } = canInvite ? await listRelations(user.profile.player_code, "friends") : { users: [] };
  const invitable = friends.filter((f) => !inGroup.has(f.player_code));
  const me = g.my_role;

  return (
    <SiteShell active="/messages">
      <div className="mx-auto max-w-2xl space-y-4">
        <a href={`/groups/${id}`} className="text-sm text-slate-500 hover:text-blue-600">← 返回群聊</a>
        {sp.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}
        {sp.ok && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{sp.ok}</p>}

        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          {me !== "member" ? (
            <form action={groupAction} className="flex gap-2">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="op" value="rename" />
              <input name="name" defaultValue={g.name} maxLength={20} required className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              <button className="rounded-lg bg-slate-100 px-3 text-sm">改群名</button>
            </form>
          ) : <h1 className="text-lg font-semibold">{g.name}</h1>}
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            <Op id={id} op={g.muted ? "unmute" : "mute"} label={g.muted ? "🔕 取消免打扰" : "开启免打扰"} />
            {me === "owner" && <Op id={id} op={g.allow_member_invite ? "invite_off" : "invite_on"}
              label={g.allow_member_invite ? "关闭普通成员邀请" : "允许普通成员邀请"} />}
          </div>
        </section>

        {canInvite && (
          <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <h2 className="mb-2 font-semibold">邀请好友</h2>
            {invitable.length ? (
              <form action={inviteToGroup}>
                <input type="hidden" name="id" value={id} />
                <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {invitable.map((f) => (
                    <label key={f.player_code} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
                      <input type="checkbox" name="codes" value={f.player_code} />
                      <Avatar url={f.avatar} n={f.default_avatar} size={24} />
                      <span className="truncate">{f.nickname}</span>
                    </label>
                  ))}
                </div>
                <button className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm text-white">发送邀请</button>
                <span className="ml-2 text-xs text-slate-400">对方同意后入群，7 天未处理自动过期</span>
              </form>
            ) : <p className="text-sm text-slate-400">没有可以邀请的好友</p>}
          </section>
        )}

        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-2 font-semibold">成员（{g.member_count}/100）</h2>
          <ul className="divide-y divide-slate-100">
            {members.map(({ member: m, role }) => {
              const self = m.player_code === user.profile!.player_code;
              return (
                <li key={m.player_code} className="flex items-center gap-3 py-2">
                  <a href={`/u/${m.player_code}`} className="flex flex-1 items-center gap-2">
                    <Avatar url={briefAvatar(m)} n={m.default_avatar} size={32} />
                    <span className="text-sm">{m.nickname}</span>
                    {ROLE[role] && <span className="rounded bg-amber-50 px-1 text-xs text-amber-600">{ROLE[role]}</span>}
                  </a>
                  {!self && me === "owner" && (
                    <span className="flex gap-3">
                      <Op id={id} op={role === "admin" ? "admin_off" : "admin_on"} code={m.player_code} label={role === "admin" ? "撤销管理员" : "设为管理员"} />
                      <Op id={id} op="transfer" code={m.player_code} label="转让群主" confirm />
                      <Op id={id} op="remove" code={m.player_code} label="移出" cls="text-slate-400 hover:text-red-600" />
                    </span>
                  )}
                  {!self && me === "admin" && role === "member" && (
                    <Op id={id} op="remove" code={m.player_code} label="移出" cls="text-slate-400 hover:text-red-600" />
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          {me === "owner" && g.member_count > 1
            ? <p className="text-sm text-slate-500">群主要先把群主转让给别人才能退出。</p>
            : <Op id={id} op="leave" label="退出群聊" cls="text-sm text-red-600" />}
          {me === "owner" && (
            <details>
              <summary className="cursor-pointer list-none text-sm text-red-600">解散群聊</summary>
              <div className="mt-2 text-sm text-slate-500">解散后所有成员都看不到这个群，不能恢复。
                <Op id={id} op="dissolve" label="确定解散" cls="ml-2 rounded bg-red-600 px-2 py-1 text-white" />
              </div>
            </details>
          )}
        </section>
      </div>
    </SiteShell>
  );
}
