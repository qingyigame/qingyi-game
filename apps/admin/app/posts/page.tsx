import { POST_CATEGORIES, POST_BODY_MAX, POST_TITLE_MAX, categoryLabel } from "@qingyi/shared";
import { createClient, requireAdmin } from "@/lib/supabase";
import { adminDeletePost, createOfficialPost, officialComment } from "@/lib/forum-actions";
import { formatBeijing } from "@/lib/time";
import { Notice, Shell } from "@/components/shell";
import { SubmitButton } from "@/components/form-ui";

export const dynamic = "force-dynamic";

const box = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

type Row = {
  id: number; game_id: number; category: string; title: string; created_at: string; deleted_at: string | null;
  delete_reason: string | null; like_count: number; comment_count: number; official_account_id: number | null;
  games: { name: string } | null; author: { nickname: string; player_code: string } | null;
};

export default async function PostsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const gameId = Number(sp.game) || null;
  const supabase = await createClient();
  let q = supabase.from("posts")
    .select("id, game_id, category, title, created_at, deleted_at, delete_reason, like_count, comment_count, official_account_id, games(name), author:profiles!posts_author_user_id_fkey(nickname, player_code)")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100);
  if (gameId) q = q.eq("game_id", gameId);
  if (sp.q) q = q.ilike("title", `%${sp.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const [{ data: posts, error }, { data: games }] = await Promise.all([
    q,
    supabase.from("games").select("id, name, status").neq("status", "deleted").order("id", { ascending: false }),
  ]);
  const back = `/posts${gameId ? `?game=${gameId}` : ""}`;

  return (
    <Shell me={me} active="/posts">
      <h1 className="mb-2 text-2xl font-semibold">帖子</h1>
      <p className="mb-4 text-sm text-slate-500">最新 100 条。玩家举报的内容在「举报」里处理；这里可以直接删帖、用官方账号发帖和回复。</p>
      <Notice ok={sp.ok} error={sp.error ?? error?.message} />

      <details className="mb-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <summary className="cursor-pointer font-semibold">用官方账号发帖</summary>
        <form action={createOfficialPost} className="mt-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <select name="game_id" required className={box} defaultValue={gameId ?? ""}>
              <option value="" disabled>选择游戏（以「游戏名运营组」身份发）</option>
              {(games ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}{g.status !== "published" ? "（未上架）" : ""}</option>)}
            </select>
            <select name="category" className={box} defaultValue="announcement">
              {POST_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <input name="title" required maxLength={POST_TITLE_MAX} placeholder={`标题（最多 ${POST_TITLE_MAX} 字）`} className={box} />
          <textarea name="body" rows={8} maxLength={POST_BODY_MAX} placeholder="正文（开服时间、兑换码、内测公测信息等都可以发在这里）" className={box} />
          <SubmitButton>发布官方帖</SubmitButton>
        </form>
      </details>

      <form className="mb-4 flex flex-wrap gap-2">
        <select name="game" defaultValue={gameId ?? ""} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          <option value="">全部游戏</option>
          {(games ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input name="q" defaultValue={sp.q ?? ""} placeholder="搜标题" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white">筛选</button>
      </form>

      <ul className="space-y-3">
        {((posts ?? []) as unknown as Row[]).map((p) => (
          <li key={p.id} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${p.deleted_at ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-400">#{p.id}</span>
              <span className="rounded bg-slate-100 px-1.5 text-xs">{categoryLabel(p.category)}</span>
              <span className="font-medium">{p.title}</span>
              <span className="text-slate-500">· {p.games?.name}</span>
              <span className="text-slate-500">· {p.official_account_id ? "官方" : p.author ? `${p.author.nickname}（${p.author.player_code}）` : "—"}</span>
              <span className="ml-auto text-xs text-slate-400">👍 {p.like_count} 💬 {p.comment_count} · {formatBeijing(p.created_at)}</span>
            </div>
            {p.deleted_at ? (
              <p className="mt-2 text-sm text-red-600">已删除{p.delete_reason ? `：${p.delete_reason}` : ""}</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-6">
                <form action={adminDeletePost} className="flex gap-2">
                  <input type="hidden" name="post_id" value={p.id} />
                  <input type="hidden" name="back" value={back} />
                  <input name="reason" required maxLength={200} placeholder="删除原因" className="rounded-lg border border-slate-300 px-2 py-1 text-sm" />
                  <SubmitButton variant="danger" confirm="确定删除这条帖子？">删除</SubmitButton>
                </form>
                <form action={officialComment} className="flex gap-2">
                  <input type="hidden" name="post_id" value={p.id} />
                  <input type="hidden" name="back" value={back} />
                  <input name="body" required maxLength={1000} placeholder="以官方账号回复这帖" className="w-64 rounded-lg border border-slate-300 px-2 py-1 text-sm" />
                  <SubmitButton variant="secondary">官方回复</SubmitButton>
                </form>
              </div>
            )}
          </li>
        ))}
        {!posts?.length && <li className="rounded-2xl bg-white p-10 text-center text-slate-400 ring-1 ring-slate-200">还没有帖子</li>}
      </ul>
    </Shell>
  );
}
