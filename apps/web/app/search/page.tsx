import { listGames } from "@/lib/games";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { SiteShell } from "@/components/site-shell";
import { GameGrid } from "@/components/game-card";
import { clearSearchHistory } from "@/lib/game-actions";

export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; after?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 30);
  const user = await getCurrentUser();
  const supabase = await createClient();

  // 登录玩家记录搜索历史（只在第一页记）
  if (q && user?.profile && !sp.after) await supabase.rpc("record_search", { p_keyword: q });
  const { data: history } = user?.profile && !q
    ? await supabase.from("user_search_history").select("keyword").order("searched_at", { ascending: false }).limit(20)
    : { data: null };
  const list = q ? await listGames({ mode: "weighted", query: q, cursor: sp.after }) : null;

  return (
    <SiteShell active="/" search={q}>
      {q ? (
        <>
          <h1 className="mb-4 text-lg font-semibold">「{q}」的搜索结果</h1>
          <GameGrid games={list!.games} empty="没有找到相关游戏，换个关键词试试。" />
          {list!.next && (
            <div className="mt-6 text-center">
              <a href={`/search?q=${encodeURIComponent(q)}&after=${encodeURIComponent(list!.next)}`}
                className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">下一页</a>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">搜索历史</h2>
            {!!history?.length && (
              <form action={clearSearchHistory}><button className="text-sm text-slate-400 hover:text-slate-600">清空</button></form>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {(history ?? []).map((h) => (
              <a key={h.keyword} href={`/search?q=${encodeURIComponent(h.keyword)}`} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700">{h.keyword}</a>
            ))}
            {!history?.length && <p className="text-sm text-slate-400">{user ? "还没有搜索记录。" : "登录后会保存搜索历史。"}</p>}
          </div>
        </div>
      )}
    </SiteShell>
  );
}
