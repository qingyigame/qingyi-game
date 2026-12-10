import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing } from "@/lib/time";
import { deleteOpsLink, saveOpsLink } from "@/lib/ops-actions";
import { Notice, Shell } from "@/components/shell";
import { Input, SubmitButton, TextArea } from "@/components/form-ui";
import { CopyField } from "@/components/copy-field";

export const dynamic = "force-dynamic";

type Row = { game_id: number; url: string; account: string; password: string; note: string; updated_at: string };

const select = "w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200";

export default async function OpsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: games }] = await Promise.all([
    supabase.from("game_ops_links").select("game_id, url, account, password, note, updated_at"),
    supabase.from("games").select("id, name").neq("status", "deleted").order("name"),
  ]);
  const nameOf = new Map((games ?? []).map((g) => [g.id as number, g.name as string]));
  const rows = ((data ?? []) as Row[]).sort((a, b) => (nameOf.get(a.game_id) ?? "").localeCompare(nameOf.get(b.game_id) ?? "", "zh"));
  const editing = rows.find((r) => r.game_id === Number(sp.edit)) ?? null;

  return (
    <Shell me={me} active="/ops">
      <h1 className="mb-2 text-2xl font-semibold">游戏运营后台</h1>
      <p className="mb-6 text-sm text-slate-500">每款游戏的运营（代理）后台入口。只有管理员能看到，账号密码点「复制」即可。</p>
      <Notice ok={sp.ok} error={sp.error} />

      <section className="mb-6 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.game_id} className="space-y-2 px-6 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{nameOf.get(r.game_id) ?? "—"}</span>
                <a href={r.url} target="_blank" rel="noopener noreferrer"
                  className="rounded-lg bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-500">打开后台 ↗</a>
                <span className="text-xs text-slate-400">更新于 {formatBeijing(r.updated_at)}</span>
                <span className="flex-1" />
                <a href={`/ops?edit=${r.game_id}`} className="text-sm text-slate-700 underline">编辑</a>
                <form action={deleteOpsLink}>
                  <input type="hidden" name="game_id" value={r.game_id} />
                  <SubmitButton variant="danger" confirm={`确定删除「${nameOf.get(r.game_id)}」的运营后台记录？`}>删除</SubmitButton>
                </form>
              </div>
              <div className="flex flex-wrap gap-2">
                <CopyField label="链接" value={r.url} />
                <CopyField label="账号" value={r.account} />
                <CopyField label="密码" value={r.password} secret />
              </div>
              {r.note && <p className="whitespace-pre-line text-sm text-slate-600">{r.note}</p>}
            </li>
          ))}
          {!rows.length && <li className="px-6 py-10 text-center text-sm text-slate-400">还没有记录</li>}
        </ul>
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="mb-4 text-lg font-semibold">{editing ? `编辑：${nameOf.get(editing.game_id)}` : "添加运营后台"}</h2>
        {/* key：切换编辑哪一条时重置表单的默认值 */}
        <form key={editing?.game_id ?? "new"} action={saveOpsLink}>
          {editing ? <input type="hidden" name="game_id" value={editing.game_id} /> : (
            <label className="mb-4 block">
              <span className="mb-1 block text-sm text-slate-700">游戏（已有记录的再选会覆盖）</span>
              <select name="game_id" required defaultValue="" className={select}>
                <option value="" disabled>请选择</option>
                {(games ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          )}
          <Input label="后台链接" name="url" type="url" defaultValue={editing?.url ?? ""} maxLength={500} required placeholder="https://" />
          <div className="grid gap-x-6 sm:grid-cols-2">
            <Input label="账号（可不填）" name="account" defaultValue={editing?.account ?? ""} maxLength={100} autoComplete="off" />
            <Input label="密码（可不填）" name="password" defaultValue={editing?.password ?? ""} maxLength={200} autoComplete="off" />
          </div>
          <TextArea label="备注（可不填，≤ 500 字）" name="note" defaultValue={editing?.note ?? ""} maxLength={500} rows={3} />
          <div className="flex gap-2">
            <SubmitButton>{editing ? "保存" : "添加"}</SubmitButton>
            {editing && <a href="/ops" className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">取消编辑</a>}
          </div>
        </form>
      </section>
    </Shell>
  );
}
