import { SITE_NAME } from "@qingyi/shared";
import { signOut } from "@/lib/actions";
import { SupportPresence } from "./support-presence";

const NAV = [
  { href: "/", label: "首页" },
  { href: "/games", label: "游戏" },
  { href: "/codes", label: "兑换码" },
  { href: "/ops", label: "运营后台" },
  { href: "/tags", label: "标签" },
  { href: "/posts", label: "帖子" },
  { href: "/reports", label: "举报" },
  { href: "/notifications", label: "通知" },
  { href: "/support", label: "客服" },
  { href: "/tickets", label: "工单" },
];

/** 后台页面外框：顶部导航 + 管理员信息 */
export function Shell({ me, active, children }: {
  me: { displayName: string; email: string | null };
  active: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="bg-white shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-6">
            <span className="font-semibold">{SITE_NAME} · 管理后台</span>
            <nav className="flex gap-1 text-sm">
              {NAV.map((n) => (
                <a
                  key={n.href}
                  href={n.href}
                  className={`rounded-lg px-3 py-1.5 ${active === n.href ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                >
                  {n.label}
                </a>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <SupportPresence />
            <span className="text-slate-600">{me.displayName}</span>
            <form action={signOut}>
              <button className="rounded-lg border border-slate-300 px-3 py-1 hover:bg-slate-50">退出</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}

export function Notice({ ok, error }: { ok?: string; error?: string }) {
  if (error) return <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (ok) return <p className="mb-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{ok}</p>;
  return null;
}
