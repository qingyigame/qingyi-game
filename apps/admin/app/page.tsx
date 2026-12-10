import { AutoRefresh } from "@/components/auto-refresh";
import { requireAdmin, createClient } from "@/lib/supabase";
import { Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const [{ count: published }, { count: drafts }, { count: reviews }, { count: reports }, { count: posts }, { data: support }] = await Promise.all([
    supabase.from("games").select("id", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("games").select("id", { count: "exact", head: true }).eq("status", "draft"),
    supabase.from("game_reviews").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("reports").select("id", { count: "exact", head: true }).in("status", ["pending", "processing"]),
    supabase.from("posts").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.rpc("admin_support_counts"),
  ]);
  const sc = (support as { unread_conversations: number; open_tickets: number } | null) ?? { unread_conversations: 0, open_tickets: 0 };
  const stats = [
    { label: "已上架游戏", value: published ?? 0, href: "/games?status=published" },
    { label: "草稿", value: drafts ?? 0, href: "/games?status=draft" },
    { label: "玩家评价", value: reviews ?? 0, href: "/games" },
    { label: "待处理举报", value: reports ?? 0, href: "/reports" },
    { label: "帖子", value: posts ?? 0, href: "/posts" },
    { label: "客服未读会话", value: sc.unread_conversations, href: "/support?f=unread" },
    { label: "未关闭工单", value: sc.open_tickets, href: "/tickets" },
  ];
  return (
    <Shell me={me} active="/">
      {/* 玩家新提交的工单不用手动刷新也能看到 */}
      <AutoRefresh seconds={10} />
      <h1 className="text-2xl font-semibold">欢迎，{me.displayName}</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <a key={s.label} href={s.href} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-slate-300">
            <div className="text-sm text-slate-500">{s.label}</div>
            <div className="mt-1 text-3xl font-semibold">{s.value}</div>
          </a>
        ))}
      </div>
      <p className="mt-8 text-sm text-slate-500">用户管理、签到积分等功能会随后续阶段加入。</p>
    </Shell>
  );
}
