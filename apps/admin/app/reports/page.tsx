import { REPORT_STATUS_LABEL, reportReasonLabel as reasonLabel } from "@qingyi/shared";
import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing } from "@/lib/time";
import { Notice, Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = { post: "帖子", comment: "评论", user: "用户" };
const FILTERS = [
  { key: "open", label: "待处理", statuses: ["pending", "processing"] },
  { key: "done", label: "已结案", statuses: ["resolved", "rejected"] },
];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const f = FILTERS.find((x) => x.key === sp.f) ?? FILTERS[0];
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("reports")
    .select("id, target_type, target_id, target_snapshot, reason, detail, status, created_at, reporter:profiles!reports_reporter_id_fkey(nickname, player_code)")
    .in("status", f.statuses)
    .order("created_at", { ascending: f.key === "open" })
    .limit(100);

  return (
    <Shell me={me} active="/reports">
      <h1 className="mb-2 text-2xl font-semibold">举报</h1>
      <p className="mb-4 text-sm text-slate-500">待处理的按时间从早到晚排，先处理等得最久的。</p>
      <Notice ok={sp.ok} error={sp.error ?? error?.message} />
      <div className="mb-4 flex gap-2">
        {FILTERS.map((x) => (
          <a key={x.key} href={`/reports?f=${x.key}`}
            className={`rounded-lg px-3 py-1.5 text-sm ${x.key === f.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{x.label}</a>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="px-4 py-2">#</th><th className="px-4 py-2">对象</th><th className="px-4 py-2">内容</th><th className="px-4 py-2">原因</th><th className="px-4 py-2">举报人</th><th className="px-4 py-2">时间</th><th className="px-4 py-2">状态</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(rows ?? []).map((r) => {
              const snap = r.target_snapshot as Record<string, string>;
              const reporter = r.reporter as unknown as { nickname: string; player_code: string } | null;
              return (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2"><a href={`/reports/${r.id}`} className="text-blue-600 hover:underline">{r.id}</a></td>
                  <td className="px-4 py-2">{TYPE_LABEL[r.target_type] ?? r.target_type}</td>
                  <td className="max-w-xs truncate px-4 py-2">
                    <a href={`/reports/${r.id}`}>{snap.title ?? snap.body ?? snap.nickname ?? r.target_id}</a>
                  </td>
                  <td className="px-4 py-2">{reasonLabel(r.reason)}</td>
                  <td className="px-4 py-2 text-slate-500">{reporter?.nickname ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-500">{formatBeijing(r.created_at)}</td>
                  <td className="px-4 py-2">{REPORT_STATUS_LABEL[r.status]}</td>
                </tr>
              );
            })}
            {!rows?.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">没有{f.label}的举报</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
