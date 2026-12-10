import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing, toBeijingInput } from "@/lib/time";
import { deleteCode, saveCode } from "@/lib/code-actions";
import { Notice, Shell } from "@/components/shell";
import { Input, SubmitButton } from "@/components/form-ui";

export const dynamic = "force-dynamic";

type Row = { id: number; game_id: number; code: string; reward: string; expires_at: string | null; is_visible: boolean };

const select = "w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200";

export default async function CodesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: games }] = await Promise.all([
    supabase.from("redeem_codes").select("id, game_id, code, reward, expires_at, is_visible")
      .is("deleted_at", null).order("game_id").order("created_at", { ascending: false }),
    supabase.from("games").select("id, name, status").neq("status", "deleted").order("name"),
  ]);
  const rows = (data ?? []) as Row[];
  const gameOf = new Map((games ?? []).map((g) => [g.id as number, g as { id: number; name: string; status: string }]));
  const editing = rows.find((r) => r.id === Number(sp.edit)) ?? null;
  const now = Date.now();
  const state = (r: Row) => {
    const s = !r.is_visible ? "已下架" : r.expires_at && Date.parse(r.expires_at) <= now ? "已过期" : "上架中";
    return gameOf.get(r.game_id)?.status === "published" ? s : `${s} · 游戏未上架`;
  };

  return (
    <Shell me={me} active="/codes">
      <h1 className="mb-2 text-2xl font-semibold">兑换码</h1>
      <p className="mb-6 text-sm text-slate-500">显示在游戏详情页的「兑换码」标签里。过期、下架，或游戏没上架的码，前台自动不显示。</p>
      <Notice ok={sp.ok} error={sp.error} />

      <section className="mb-6 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <span className="w-28 shrink-0 truncate text-slate-500">{gameOf.get(r.game_id)?.name ?? "—"}</span>
              <span className="font-mono font-semibold">{r.code}</span>
              <span className="min-w-0 flex-1 text-slate-600">{r.reward}</span>
              <span className="text-xs text-slate-500">{r.expires_at ? `至 ${formatBeijing(r.expires_at)}` : "长期有效"}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{state(r)}</span>
              <a href={`/codes?edit=${r.id}`} className="text-slate-700 underline">编辑</a>
              <form action={deleteCode}>
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton variant="danger" confirm={`确定删除兑换码「${r.code}」？`}>删除</SubmitButton>
              </form>
            </li>
          ))}
          {!rows.length && <li className="px-6 py-10 text-center text-sm text-slate-400">还没有兑换码</li>}
        </ul>
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="mb-4 text-lg font-semibold">{editing ? "编辑兑换码" : "添加兑换码"}</h2>
        {/* key：切换编辑哪一条时重置表单的默认值 */}
        <form key={editing?.id ?? "new"} action={saveCode}>
          {editing && <input type="hidden" name="id" value={editing.id} />}
          <label className="mb-4 block">
            <span className="mb-1 block text-sm text-slate-700">游戏</span>
            <select name="game_id" required defaultValue={editing?.game_id ?? ""} className={select}>
              <option value="" disabled>请选择</option>
              {(games ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <div className="grid gap-x-6 sm:grid-cols-3">
            <Input label="兑换码（≤ 100 字）" name="code" defaultValue={editing?.code ?? ""} maxLength={100} required />
            <Input label="奖励说明（可不填，≤ 100 字）" name="reward" defaultValue={editing?.reward ?? ""} maxLength={100} placeholder="例如：钻石 ×100" />
            <Input label="有效期至（北京时间，不填 = 长期有效）" name="expires_at" type="datetime-local" defaultValue={toBeijingInput(editing?.expires_at)} />
          </div>
          <label className="mb-4 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="is_visible" value="1" defaultChecked={editing?.is_visible ?? true} />
            在前台显示
          </label>
          <div className="flex gap-2">
            <SubmitButton>{editing ? "保存" : "添加"}</SubmitButton>
            {editing && <a href="/codes" className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">取消编辑</a>}
          </div>
        </form>
      </section>
    </Shell>
  );
}
