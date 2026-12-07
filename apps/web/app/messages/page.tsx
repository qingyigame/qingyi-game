import { redirect } from "next/navigation";
import { relativeTime } from "@qingyi/shared";
import { createClient, getCurrentUser, publicUrl } from "@/lib/supabase/server";
import { authorAvatar, type Author } from "@/lib/forum";
import { getUnreadCounts } from "@/lib/social";
import { respondFriendRequest } from "@/lib/social-actions";
import { respondGroupInvitation } from "@/lib/chat-actions";
import { briefAvatar, getChatUnread, listChats } from "@/lib/chat";
import { Realtime } from "@/components/realtime";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";
export const metadata = { title: "消息 - 青衣游戏" };

const TABS = [
  { key: "reply", label: "回复与 @", icon: "💬" },
  { key: "like", label: "点赞收藏", icon: "👍" },
  { key: "friend", label: "好友通知", icon: "👥" },
  { key: "system", label: "系统通知", icon: "📢" },
] as const;
type Tab = (typeof TABS)[number]["key"];

type Note = {
  id: number; kind: string; object_type: string; object_id: number; post_id: number | null; actor_count: number;
  actor: Author | null; preview: string; is_read: boolean; updated_at: string; request_status: string | null;
};
type SysNote = { id: number; title: string; body: string; image_key: string | null; publish_at: string; is_read: boolean };

function verb(n: Note): string {
  const more = n.actor_count > 1 ? ` 等 ${n.actor_count} 人` : "";
  const what = n.object_type === "comment" ? "评论" : "帖子";
  switch (n.kind) {
    case "reply": return "回复了你";
    case "mention": return `在${what}里 @ 了你`;
    case "like": return `${more}赞了你的${what}`;
    case "favorite": return `${more}收藏了你的帖子`;
    case "new_follower": return `${more}关注了你`;
    case "friend_request": return "请求加你为好友";
    case "friend_accepted": return "通过了你的好友验证，你们已是好友";
    case "group_invite": return "邀请你加入群聊";
    default: return "";
  }
}

const REQ: Record<string, string> = { accepted: "已接受", rejected: "已拒绝", expired: "已过期", cancelled: "对方已撤回" };

export default async function Messages({ searchParams }: {
  searchParams: Promise<{ tab?: string; view?: string; after?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/messages");
  if (!user.profile) redirect("/onboarding");
  const tab: Tab | null = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : null;
  const view = sp.view === "groups" ? "groups" : "dm";
  const supabase = await createClient();
  const [unread, chatUnread, chats] = await Promise.all([
    getUnreadCounts(), getChatUnread(), tab ? Promise.resolve(null) : listChats(),
  ]);

  let notes: Note[] = [];
  let sys: SysNote[] = [];
  let next: string | null = null;
  const [afterAt, afterId] = (sp.after ?? "").split("|");
  if (!tab) {
    // 默认页：私信 / 群聊列表
  } else if (tab === "system") {
    const { data } = await supabase.rpc("list_system_notifications", {
      p_after_at: afterAt || null, p_after_id: Number(afterId) || null,
    });
    sys = (data ?? []) as SysNote[];
    if (sys.length === 30) next = `${sys[29].publish_at}|${sys[29].id}`;
    if (unread?.system) await supabase.rpc("mark_system_notifications_read");
  } else {
    const { data } = await supabase.rpc("list_notifications", {
      p_group: tab, p_after_at: afterAt || null, p_after_id: Number(afterId) || null, p_limit: 30,
    });
    notes = (data ?? []) as Note[];
    if (notes.length === 30) next = `${notes[29].updated_at}|${notes[29].id}`;
    if (unread?.[tab]) await supabase.rpc("mark_notifications_read", { p_group: tab });
  }
  const back = tab ? `/messages?tab=${tab}` : "/messages";

  return (
    <SiteShell active="/messages">
      <Realtime events={["dm", "group", "notify"]} />
      <div className="mx-auto max-w-2xl">
        {sp.error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}
        {sp.ok && <p className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{sp.ok}</p>}
        <div className="mb-4 grid grid-cols-4 gap-2">
          {TABS.map((t) => {
            const n = t.key === tab ? 0 : unread?.[t.key] ?? 0;
            return (
              <a key={t.key} href={t.key === tab ? "/messages" : `/messages?tab=${t.key}`}
                className={`relative flex flex-col items-center rounded-2xl py-3 text-xs ${t.key === tab ? "bg-blue-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
                <span className="text-xl">{t.icon}</span>
                <span className="mt-1">{t.label}</span>
                {n > 0 && <span className="absolute right-2 top-2 min-w-5 rounded-full bg-red-500 px-1.5 text-center text-[11px] leading-5 text-white">{n > 99 ? "99+" : n}</span>}
              </a>
            );
          })}
        </div>

        {!tab && chats && (
          <section>
            <div className="mb-3 flex items-center gap-2">
              {[{ k: "dm", l: "私信", n: chatUnread.direct }, { k: "groups", l: "群聊", n: chatUnread.groups }].map((x) => (
                <a key={x.k} href={x.k === "dm" ? "/messages" : "/messages?view=groups"}
                  className={`relative rounded-full px-4 py-1.5 text-sm ${view === x.k ? "bg-blue-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
                  {x.l}{x.n > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[11px] text-white">{x.n > 99 ? "99+" : x.n}</span>}
                </a>
              ))}
              {view === "groups" && <a href="/groups/new" className="ml-auto text-sm text-blue-600">＋ 创建群聊</a>}
            </div>
            <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
              {view === "dm" ? chats.dms.map((c) => (
                <li key={c.id}>
                  <a href={`/chat/${c.id}`} className="flex items-center gap-3 p-3 hover:bg-slate-50">
                    <Avatar url={briefAvatar(c.other)} n={c.other.default_avatar} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{c.other.nickname}</span>
                        {c.muted && <span className="text-xs">🔕</span>}
                        {c.last_message_at && <span className="ml-auto text-xs text-slate-400">{relativeTime(c.last_message_at)}</span>}
                      </div>
                      <div className="truncate text-sm text-slate-500">{c.last_preview ?? ""}</div>
                    </div>
                    {c.unread > 0 && <span className={`rounded-full px-1.5 text-xs text-white ${c.muted ? "bg-slate-300" : "bg-red-500"}`}>{c.unread}</span>}
                  </a>
                </li>
              )) : chats.groups.map((g) => (
                <li key={g.id}>
                  <a href={`/groups/${g.id}`} className="flex items-center gap-3 p-3 hover:bg-slate-50">
                    {g.avatar_key ? <img src={publicUrl(g.avatar_key)} alt="" className="h-11 w-11 rounded-xl object-cover" />
                      : <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 font-medium text-blue-700">{g.name.slice(0, 1)}</span>}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{g.name}</span>
                        <span className="text-xs text-slate-400">{g.member_count} 人</span>
                        {g.muted && <span className="text-xs">🔕</span>}
                        {g.last_message_at && <span className="ml-auto text-xs text-slate-400">{relativeTime(g.last_message_at)}</span>}
                      </div>
                      <div className="truncate text-sm text-slate-500">{g.last_preview ?? ""}</div>
                    </div>
                    {g.unread > 0 && <span className={`rounded-full px-1.5 text-xs text-white ${g.muted ? "bg-slate-300" : "bg-red-500"}`}>{g.unread}</span>}
                  </a>
                </li>
              ))}
              {view === "dm" && !chats.dms.length && <li className="py-12 text-center text-sm text-slate-400">还没有私信。在好友的主页点「发私信」开始聊天。</li>}
              {view === "groups" && !chats.groups.length && <li className="py-12 text-center text-sm text-slate-400">还没有群聊</li>}
            </ul>
          </section>
        )}

        {!tab ? null : tab === "system" ? (
          <ul className="space-y-3">
            {sys.map((s) => (
              <li key={s.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                <div className="flex items-center gap-2">
                  {!s.is_read && <span className="h-2 w-2 rounded-full bg-red-500" />}
                  <h3 className="font-semibold">{s.title}</h3>
                  <span className="ml-auto text-xs text-slate-400">{relativeTime(s.publish_at)}</span>
                </div>
                {s.body && <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{s.body}</p>}
                {s.image_key && <img src={publicUrl(s.image_key)} alt="" className="mt-2 max-h-64 rounded-lg" />}
              </li>
            ))}
            {!sys.length && <li className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400 ring-1 ring-slate-200">暂无系统通知</li>}
          </ul>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
            {notes.map((n) => {
              const href = n.post_id ? `/posts/${n.post_id}${n.object_type === "comment" ? `#c${n.object_id}` : ""}`
                : n.actor?.player_code ? `/u/${n.actor.player_code}` : null;
              return (
                <li key={n.id} className={`flex gap-3 p-4 ${n.is_read ? "" : "bg-blue-50/40"}`}>
                  <a href={n.actor?.player_code ? `/u/${n.actor.player_code}` : n.actor?.type === "official" && n.actor.id ? `/o/${n.actor.id}` : "#"} className="shrink-0">
                    <Avatar url={authorAvatar(n.actor)} n={n.actor?.default_avatar ?? 1} size={40} />
                  </a>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm">
                      <span className="font-medium">{n.actor?.name ?? "有人"}</span>
                      {n.actor?.type === "official" && <span className="ml-1 rounded bg-blue-600 px-1 text-xs text-white">官方</span>}
                      <span className="text-slate-600"> {verb(n)}</span>
                    </div>
                    {n.preview && (
                      href ? <a href={href} className="mt-1 line-clamp-2 block text-sm text-slate-500 hover:text-blue-600">{n.preview}</a>
                        : <p className="mt-1 line-clamp-2 text-sm text-slate-500">「{n.preview}」</p>
                    )}
                    {!n.preview && href && n.post_id && <a href={href} className="mt-1 block text-sm text-blue-600">查看</a>}
                    {n.kind === "group_invite" && (
                      n.request_status === "pending" ? (
                        <form action={respondGroupInvitation} className="mt-2 flex gap-2">
                          <input type="hidden" name="id" value={n.object_id} />
                          <button name="op" value="accept" className="rounded-lg bg-green-600 px-3 py-1 text-sm text-white">加入</button>
                          <button name="op" value="reject" className="rounded-lg bg-slate-100 px-3 py-1 text-sm text-slate-700">拒绝</button>
                        </form>
                      ) : <p className="mt-1 text-xs text-slate-400">{n.request_status === "accepted" ? "已加入" : REQ[n.request_status ?? ""] ?? ""}</p>
                    )}
                    {n.kind === "friend_request" && (
                      n.request_status === "pending" ? (
                        <form action={respondFriendRequest} className="mt-2 flex gap-2">
                          <input type="hidden" name="id" value={n.object_id} />
                          <input type="hidden" name="back" value={back} />
                          <button name="op" value="accept" className="rounded-lg bg-green-600 px-3 py-1 text-sm text-white">接受</button>
                          <button name="op" value="reject" className="rounded-lg bg-slate-100 px-3 py-1 text-sm text-slate-700">拒绝</button>
                        </form>
                      ) : <p className="mt-1 text-xs text-slate-400">{REQ[n.request_status ?? ""] ?? ""}</p>
                    )}
                    <div className="mt-1 text-xs text-slate-400">{relativeTime(n.updated_at)}</div>
                  </div>
                </li>
              );
            })}
            {!notes.length && <li className="py-16 text-center text-sm text-slate-400">暂无通知</li>}
          </ul>
        )}
        {next && (
          <div className="mt-4 text-center">
            <a href={`${back}&after=${encodeURIComponent(next)}`} className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">更多</a>
          </div>
        )}
      </div>
    </SiteShell>
  );
}
