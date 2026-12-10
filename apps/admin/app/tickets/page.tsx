import { AutoRefresh } from "@/components/auto-refresh";
import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing } from "@/lib/time";
import { TICKET_STATUS_COLOR, TICKET_STATUS_LABEL, type Brief, type TicketStatus } from "@/lib/support";
import { Notice, Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

const FILTERS: { key: string; label: string; status: TicketStatus | null }[] = [
  { key: "active", label: "未关闭", status: null },
  { key: "open", label: "待处理", status: "open" },
  { key: "in_progress", label: "处理中", status: "in_progress" },
  { key: "waiting_user", label: "等用户回复", status: "waiting_user" },
  { key: "resolved", label: "已解决", status: "resolved" },
  { key: "closed", label: "已关闭", status: "closed" },
];

type Row = {
  id: number; conversation_id: string; status: TicketStatus; subject: string; contact_email: string | null;
  created_at: string; updated_at: string; is_guest: boolean; user_brief: Brief;
};

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const f = FILTERS.find((x) => x.key === sp.f) ?? FILTERS[0];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_tickets", { p_status: f.status, p_limit: 100 });
  const rows = (data as Row[] | null) ?? [];

  return (
    <Shell me={me} active="/tickets">
      {/* 玩家新提交的工单不用手动刷新也能看到 */}
      <AutoRefresh seconds={10} />
      <h1 className="mb-2 text-2xl font-semibold">工单</h1>
      <p className="mb-4 text-sm text-slate-500">客服不在线时的留言会自动建工单。点一行进入对应会话处理。</p>
      <Notice ok={sp.ok} error={sp.error ?? error?.message} />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((x) => (
          <a key={x.key} href={`/tickets?f=${x.key}`}
            className={`rounded-lg px-3 py-1.5 text-sm ${x.key === f.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{x.label}</a>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="px-4 py-2">#</th><th className="px-4 py-2">标题</th><th className="px-4 py-2">联系人</th><th className="px-4 py-2">状态</th><th className="px-4 py-2">创建</th><th className="px-4 py-2">更新</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="px-4 py-2 text-slate-400">{r.id}</td>
                <td className="max-w-xs truncate px-4 py-2"><a href={`/support?f=all&c=${r.conversation_id}`} className="text-blue-600 hover:underline">{r.subject}</a></td>
                <td className="px-4 py-2">
                  {r.is_guest ? <span className="text-slate-500">游客</span> : <span>{r.user_brief?.nickname}</span>}
                  <div className="text-xs text-slate-400">{r.contact_email}</div>
                </td>
                <td className="px-4 py-2"><span className={`rounded px-1.5 py-0.5 text-xs ${TICKET_STATUS_COLOR[r.status]}`}>{TICKET_STATUS_LABEL[r.status]}</span></td>
                <td className="px-4 py-2 text-slate-500">{formatBeijing(r.created_at)}</td>
                <td className="px-4 py-2 text-slate-500">{formatBeijing(r.updated_at)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">没有工单</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
