import { notFound } from "next/navigation";
import { PENALTY_TYPES, REPORT_STATUS_LABEL, reportReasonLabel } from "@qingyi/shared";
import { createClient, requireAdmin } from "@/lib/supabase";
import { handleReport } from "@/lib/forum-actions";
import { formatBeijing } from "@/lib/time";
import { Notice, Shell } from "@/components/shell";
import { SubmitButton } from "@/components/form-ui";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  processing: "标记处理中", note: "备注", remove_content: "删除内容", penalty: "处罚", resolve: "已处理", reject: "不予处理",
};
const TYPE_LABEL: Record<string, string> = { post: "帖子", comment: "评论", user: "用户" };
const box = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default async function ReportPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: r }, { data: acts }] = await Promise.all([
    supabase.from("reports")
      .select("id, target_type, target_id, target_snapshot, reason, detail, status, created_at, handled_at, admin_note, reporter:profiles!reports_reporter_id_fkey(nickname, player_code)")
      .eq("id", id).maybeSingle(),
    supabase.from("report_actions").select("id, action, note, penalty_id, created_at").eq("report_id", id).order("created_at"),
  ]);
  if (!r) notFound();
  const snap = r.target_snapshot as Record<string, string | null>;
  const reporter = r.reporter as unknown as { nickname: string; player_code: string } | null;
  const open = r.status === "pending" || r.status === "processing";

  // 被举报人：帖子/评论的作者，或被举报的用户
  const authorId = r.target_type === "user" ? snap.user_id : snap.author_user_id;
  const { data: author } = authorId
    ? await supabase.from("profiles").select("nickname, player_code").eq("id", authorId).maybeSingle()
    : { data: null };
  const { count: priorCount } = authorId
    ? await supabase.from("user_penalties").select("id", { count: "exact", head: true }).eq("user_id", authorId)
    : { count: 0 };

  return (
    <Shell me={me} active="/reports">
      <a href="/reports" className="text-sm text-slate-500 hover:text-slate-800">← 举报列表</a>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">举报 #{r.id} <span className="text-base font-normal text-slate-500">{REPORT_STATUS_LABEL[r.status]}</span></h1>
      <Notice ok={sp.ok} error={sp.error} />

      <div className="grid gap-6 md:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h2 className="mb-3 font-semibold">被举报的{TYPE_LABEL[r.target_type] ?? r.target_type}（举报时的样子）</h2>
            {snap.title && <p className="mb-2 font-medium">{snap.title}</p>}
            {(snap.body ?? snap.bio) && <p className="whitespace-pre-line break-words rounded-lg bg-slate-50 p-3 text-sm">{snap.body ?? snap.bio}</p>}
            {snap.nickname && <p className="text-sm">昵称：{snap.nickname}（{snap.player_code}）</p>}
            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-slate-500">作者</dt>
              <dd>{snap.official_account_id ? "官方账号" : author ? `${author.nickname}（${author.player_code}）` : "—"}</dd>
              <dt className="text-slate-500">此人以往处罚</dt><dd>{priorCount ?? 0} 次</dd>
              <dt className="text-slate-500">对象编号</dt><dd>{r.target_id}</dd>
            </dl>
          </section>

          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h2 className="mb-3 font-semibold">举报信息</h2>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt className="text-slate-500">原因</dt><dd>{reportReasonLabel(r.reason)}</dd>
              <dt className="text-slate-500">举报人</dt><dd>{reporter ? `${reporter.nickname}（${reporter.player_code}）` : "—"}</dd>
              <dt className="text-slate-500">时间</dt><dd>{formatBeijing(r.created_at)}</dd>
            </dl>
            {r.detail && <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm">{r.detail}</p>}
          </section>

          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h2 className="mb-3 font-semibold">处理记录</h2>
            <ul className="space-y-2 text-sm">
              {(acts ?? []).map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="shrink-0 text-slate-400">{formatBeijing(a.created_at)}</span>
                  <span className="font-medium">{ACTION_LABEL[a.action] ?? a.action}</span>
                  <span className="text-slate-600">{a.note}</span>
                </li>
              ))}
              {!acts?.length && <li className="text-slate-400">还没有处理</li>}
            </ul>
          </section>
        </div>

        <aside className="space-y-4">
          <form action={handleReport} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <input type="hidden" name="report_id" value={r.id} />
            <h2 className="mb-3 font-semibold">处理</h2>
            <label className="mb-3 block text-sm">
              <span className="mb-1 block text-slate-600">说明 / 原因（会记录下来）</span>
              <textarea name="note" rows={3} maxLength={500} className={box} />
            </label>
            {open ? (
              <div className="flex flex-wrap gap-2">
                {r.status === "pending" && <SubmitButton variant="secondary" name="action" value="processing">标记处理中</SubmitButton>}
                {(r.target_type === "post" || r.target_type === "comment") && (
                  <SubmitButton variant="danger" name="action" value="remove_content" confirm="确定删除被举报的内容？">删除内容</SubmitButton>
                )}
                <SubmitButton name="action" value="resolve">结案：已处理</SubmitButton>
                <SubmitButton variant="secondary" name="action" value="reject">结案：不予处理</SubmitButton>
              </div>
            ) : (
              <SubmitButton variant="secondary" name="action" value="note">只加备注</SubmitButton>
            )}
          </form>

          {open && authorId && (
            <form action={handleReport} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <input type="hidden" name="report_id" value={r.id} />
              <input type="hidden" name="action" value="penalty" />
              <h2 className="mb-3 font-semibold">处罚 {author?.nickname}</h2>
              <select name="penalty_type" className={`${box} mb-3`} defaultValue="warning">
                {PENALTY_TYPES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <label className="mb-3 block text-sm">
                <span className="mb-1 block text-slate-600">到期时间（北京时间，禁言 / 临时封禁必填）</span>
                <input type="datetime-local" name="ends_at" className={box} />
              </label>
              <label className="mb-3 block text-sm">
                <span className="mb-1 block text-slate-600">处罚原因（玩家能看到）</span>
                <input name="note" required maxLength={500} className={box} />
              </label>
              <SubmitButton variant="danger" confirm="确定处罚？">执行处罚</SubmitButton>
            </form>
          )}
        </aside>
      </div>
    </Shell>
  );
}
