import { notFound } from "next/navigation";
import { noticeText } from "@qingyi/shared";
import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing, toBeijingInput } from "@/lib/time";
import { deleteNotice, saveNotice } from "@/lib/notice-actions";
import { Notice, Shell } from "@/components/shell";
import { Input, SubmitButton, TextArea } from "@/components/form-ui";

export const dynamic = "force-dynamic";

type Row = {
  id: number; title: string; body: unknown; starts_at: string | null; ends_at: string | null;
  is_visible: boolean; sort: number; created_at: string;
};

function state(n: Row, now: number): string {
  if (!n.is_visible) return "隐藏";
  if (n.starts_at && Date.parse(n.starts_at) > now) return "未开始";
  if (n.ends_at && Date.parse(n.ends_at) <= now) return "已结束";
  return "显示中";
}

export default async function NoticesPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const gameId = Number(id);
  if (!Number.isInteger(gameId)) notFound();

  const supabase = await createClient();
  const [{ data: g }, { data }] = await Promise.all([
    supabase.from("games").select("id, name").eq("id", gameId).neq("status", "deleted").maybeSingle(),
    supabase.from("activities").select("id, title, body, starts_at, ends_at, is_visible, sort, created_at")
      .eq("game_id", gameId).is("deleted_at", null).order("sort").order("created_at", { ascending: false }),
  ]);
  if (!g) notFound();
  const rows = (data ?? []) as Row[];
  const editing = rows.find((r) => r.id === Number(sp.edit)) ?? null;
  const now = Date.now();

  return (
    <Shell me={me} active="/games">
      <a href={`/games/${g.id}`} className="text-sm text-slate-500">← {g.name}</a>
      <h1 className="mt-2 mb-6 text-2xl font-semibold">{g.name} · 公告</h1>
      <Notice ok={sp.ok} error={sp.error} />

      <section className="mb-6 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <ul className="divide-y divide-slate-100">
          {rows.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{state(n, now)}</span>
              <span className="min-w-0 flex-1 font-medium">{n.title}</span>
              <span className="text-xs text-slate-500">
                排序 {n.sort} · {formatBeijing(n.starts_at)} ~ {formatBeijing(n.ends_at)}
              </span>
              <a href={`/games/${g.id}/notices?edit=${n.id}`} className="text-slate-700 underline">编辑</a>
              <form action={deleteNotice}>
                <input type="hidden" name="game_id" value={g.id} />
                <input type="hidden" name="id" value={n.id} />
                <SubmitButton variant="danger" confirm={`确定删除公告「${n.title}」？`}>删除</SubmitButton>
              </form>
            </li>
          ))}
          {!rows.length && <li className="px-6 py-10 text-center text-sm text-slate-400">还没有公告</li>}
        </ul>
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="mb-4 text-lg font-semibold">{editing ? "编辑公告" : "新建公告"}</h2>
        {/* key：切换编辑哪一条时重置表单的默认值 */}
        <form key={editing?.id ?? "new"} action={saveNotice}>
          <input type="hidden" name="game_id" value={g.id} />
          {editing && <input type="hidden" name="id" value={editing.id} />}
          <Input label="标题（≤ 40 字）" name="title" defaultValue={editing?.title ?? ""} maxLength={40} required />
          <TextArea label="正文" name="text" defaultValue={editing ? noticeText(editing.body) : ""} rows={8} hint="纯文本，换行会保留" />
          <div className="grid gap-x-6 sm:grid-cols-3">
            <Input label="开始显示（北京时间，可不填）" name="starts_at" type="datetime-local" defaultValue={toBeijingInput(editing?.starts_at)} />
            <Input label="结束显示（北京时间，可不填）" name="ends_at" type="datetime-local" defaultValue={toBeijingInput(editing?.ends_at)} />
            <Input label="排序（数字小的在前）" name="sort" type="number" defaultValue={editing?.sort ?? 0} />
          </div>
          <label className="mb-4 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="is_visible" value="1" defaultChecked={editing?.is_visible ?? true} />
            在专属页上显示
          </label>
          <div className="flex gap-2">
            <SubmitButton>{editing ? "保存" : "发布"}</SubmitButton>
            {editing && <a href={`/games/${g.id}/notices`} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">取消编辑</a>}
          </div>
        </form>
      </section>
    </Shell>
  );
}
