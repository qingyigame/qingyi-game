import { SITE_NAME } from "@qingyi/shared";
import { getCurrentUser } from "@/lib/supabase/server";
import { getUnreadCounts } from "@/lib/social";
import { getChatUnread } from "@/lib/chat";
import { createClient } from "@/lib/supabase/server";
import { Avatar } from "./avatar";
import { SearchBox } from "./search-box";
import { Realtime } from "./realtime";

const NAV = [
  { href: "/", label: "找游戏", icon: "🎮" },
  { href: "/forum", label: "论坛", icon: "💬" },
  { href: "/support", label: "客服", icon: "🎧" },
  { href: "/messages", label: "消息", icon: "🔔" },
  { href: "/me", label: "我的", icon: "👤" },
];

/** 前台页面外框：顶部（logo、搜索、头像）+ 手机底部五项导航 */
export async function SiteShell({ active, search = "", children }: { active: string; search?: string; children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [unread, chat, support] = user?.profile
    ? await Promise.all([getUnreadCounts(), getChatUnread(), supportUnread()])
    : [null, null, 0];
  const badge = (unread ? unread.reply + unread.like + unread.friend + unread.system : 0) + (chat ? chat.direct + chat.groups : 0);
  const count = (href: string) => (href === "/messages" ? badge : href === "/support" ? support : 0);
  const dot = (href: string) => count(href) > 0 && (
    <span className="absolute -right-1.5 -top-1 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] leading-4 text-white">{count(href) > 99 ? "99+" : count(href)}</span>
  );
  return (
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900 md:pb-0">
      {/* 登录玩家在任何页面都实时收私信、群聊、通知、客服回复，红点马上更新 */}
      {user?.profile && <Realtime events={["notify", "dm", "group", "support"]} />}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5">
          <a href="/" className="shrink-0 text-lg font-bold text-blue-600">{SITE_NAME}</a>
          <nav className="hidden gap-1 md:flex">
            {NAV.slice(0, 4).map((n) => (
              <a key={n.href} href={n.href}
                className={`rounded-lg px-3 py-1.5 text-sm ${active === n.href ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-100"}`}>
                <span className="relative">{n.label}{dot(n.href)}</span>
              </a>
            ))}
          </nav>
          <div className="mx-auto w-full max-w-md"><SearchBox initial={search} /></div>
          {user?.profile ? (
            <a href="/me" title={user.profile.nickname} className="shrink-0">
              <Avatar url={user.profile.avatar_url} n={user.profile.default_avatar} size={34} />
            </a>
          ) : (
            <a href="/login" className="shrink-0 rounded-full bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700">登录</a>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-4 md:py-6">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white md:hidden">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} className={`flex flex-col items-center py-2 text-xs ${active === n.href ? "text-blue-600" : "text-slate-500"}`}>
            <span className="relative text-lg leading-none">{n.icon}{dot(n.href)}</span>
            <span className="mt-1">{n.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

async function supportUnread(): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("support_unread");
  return typeof data === "number" ? data : 0;
}
