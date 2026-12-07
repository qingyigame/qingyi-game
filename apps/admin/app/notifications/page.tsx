import { createClient, requireAdmin } from "@/lib/supabase";
import { revokeSystemNotification, sendSystemNotification } from "@/lib/forum-actions";
import { formatBeijing } from "@/lib/time";
import { Notice, Shell } from "@/components/shell";
import { SubmitButton } from "@/components/form-ui";

export const dynamic = "force-dynamic";

const box = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("system_notifications")
    .select("id, title, body, audience, publish_at, revoked_at, created_at, system_notification_targets(count), system_notification_reads(count)")
    .order("id", { ascending: false }).limit(50);
  const now = Date.now();

  return (
    <Shell me={me} active="/notifications">
      <h1 className="mb-2 text-2xl font-semibold">系统通知</h1>
      <p className="mb-4 text-sm text-slate-500">玩家在「消息 → 系统通知」里看到。全站通知只发给发布时已注册的玩家；撤回后所有人立即看不到。</p>
      <Notice ok={sp.ok} error={sp.error ?? error?.message} />

      <form action={sendSystemNotification} className="mb-8 space-y-3 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <input name="title" required maxLength={40} placeholder="标题（最多 40 字）" className={box} />
        <textarea name="body" rows={5} maxLength={2000} placeholder="正文（最多 2000 字）" className={box} />
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">指定玩家 ID（多个用逗号或空格分开；留空 = 全站）</span>
            <input name="codes" placeholder="例如 QY123456, QY234567" className={box} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">定时发布（北京时间；留空 = 立即）</span>
            <input type="datetime-local" name="publish_at" className={box} />
          </label>
        </div>
        <SubmitButton confirm="确定发送这条通知？">发送</SubmitButton>
      </form>

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="px-4 py-2">标题</th><th className="px-4 py-2">范围</th><th className="px-4 py-2">发布时间</th><th className="px-4 py-2">已读</th><th className="px-4 py-2">状态</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(rows ?? []).map((n) => {
              const targets = (n.system_notification_targets as unknown as { count: number }[])?.[0]?.count ?? 0;
              const reads = (n.system_notification_reads as unknown as { count: number }[])?.[0]?.count ?? 0;
              const pending = new Date(n.publish_at).getTime() > now;
              return (
                <tr key={n.id}>
                  <td className="max-w-xs px-4 py-2"><div className="truncate font-medium">{n.title}</div><div className="truncate text-xs text-slate-400">{n.body}</div></td>
                  <td className="px-4 py-2">{n.audience === "all" ? "全站" : `${targets} 位玩家`}</td>
                  <td className="px-4 py-2 text-slate-500">{formatBeijing(n.publish_at)}</td>
                  <td className="px-4 py-2">{reads}</td>
                  <td className="px-4 py-2">{n.revoked_at ? <span className="text-slate-400">已撤回</span> : pending ? <span className="text-amber-600">待发布</span> : <span className="text-green-700">已发布</span>}</td>
                  <td className="px-4 py-2 text-right">
                    {!n.revoked_at && (
                      <form action={revokeSystemNotification}>
                        <input type="hidden" name="id" value={n.id} />
                        <SubmitButton variant="danger" confirm="撤回后所有人都看不到这条通知，确定？">撤回</SubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows?.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">还没有发过通知</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
