import { GAME_STATUS_LABEL, averageRating, type GameStatus } from "@qingyi/shared";
import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing } from "@/lib/time";
import { Notice, Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "全部" },
  { key: "published", label: "已上架" },
  { key: "draft", label: "草稿" },
  { key: "unpublished", label: "已下架" },
];

const BADGE: Record<string, string> = {
  published: "bg-green-100 text-green-700",
  draft: "bg-slate-200 text-slate-700",
  unpublished: "bg-amber-100 text-amber-700",
};

export default async function GamesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase
    .from("games")
    .select("id, slug, name, status, release_at, rating_sum, rating_count, updated_at")
    .neq("status", "deleted")
    .order("updated_at", { ascending: false })
    .limit(200);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.q) q = q.ilike("name", `%${sp.q.replace(/[%_\\]/g, "")}%`);
  const { data: games, error } = await q;

  return (
    <Shell me={me} active="/games">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">游戏</h1>
        <a href="/games/new" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">新建游戏</a>
      </div>
      <Notice ok={sp.ok} error={sp.error ?? error?.message} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <a
            key={f.key}
            href={f.key ? `/games?status=${f.key}` : "/games"}
            className={`rounded-full px-3 py-1 text-sm ${(sp.status ?? "") === f.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
          >
            {f.label}
          </a>
        ))}
        <form className="ml-auto">
          {sp.status && <input type="hidden" name="status" value={sp.status} />}
          <input name="q" defaultValue={sp.q} placeholder="搜索游戏名" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </form>
      </div>
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">游戏</th>
              <th className="px-4 py-2 font-medium">状态</th>
              <th className="px-4 py-2 font-medium">上架时间</th>
              <th className="px-4 py-2 font-medium">评分</th>
              <th className="px-4 py-2 font-medium">最后修改</th>
            </tr>
          </thead>
          <tbody>
            {(games ?? []).map((g) => {
              const avg = averageRating(g.rating_sum, g.rating_count);
              return (
                <tr key={g.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <a href={`/games/${g.id}`} className="font-medium text-slate-900 hover:underline">{g.name}</a>
                    <div className="text-xs text-slate-400">/games/{g.slug}</div>
                  </td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${BADGE[g.status] ?? ""}`}>{GAME_STATUS_LABEL[g.status as GameStatus]}</span>
                  </td>
                  <td className="px-4 py-2 text-slate-600">{formatBeijing(g.release_at)}</td>
                  <td className="px-4 py-2 text-slate-600">{avg === null ? "—" : `${avg}（${g.rating_count} 条）`}</td>
                  <td className="px-4 py-2 text-slate-600">{formatBeijing(g.updated_at)}</td>
                </tr>
              );
            })}
            {!games?.length && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">还没有游戏，点右上角「新建游戏」。</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
