import { redirect } from "next/navigation";
import { GAME_SORTS, type GameSort } from "@qingyi/shared";
import { getCurrentUser, createClient } from "@/lib/supabase/server";
import { listGames, listTagGroups } from "@/lib/games";
import { SiteShell } from "@/components/site-shell";
import { GameGrid } from "@/components/game-card";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "featured", label: "推荐" },
  { key: "today", label: "今日游戏" },
  { key: "category", label: "游戏分类" },
  { key: "library", label: "游戏库" },
] as const;

type SP = { tab?: string; sort?: string; tags?: string; after?: string; reset?: string };

function href(sp: SP, patch: Partial<SP>): string {
  const next = { ...sp, ...patch, reset: undefined };
  const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
  return q ? `/?${q}` : "/";
}

export default async function FindGames({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (user && !user.profile) redirect("/onboarding");

  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : "featured";
  const sort: GameSort = GAME_SORTS.some((s) => s.key === sp.sort) ? (sp.sort as GameSort) : "weighted";
  const tagIds = (sp.tags ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 10);

  const supabase = await createClient();
  const [{ data: activities }, groups, list] = await Promise.all([
    supabase.from("activities").select("id, title, link_url").is("game_id", null).order("sort").order("id", { ascending: false }).limit(5),
    tab === "category" ? listTagGroups() : Promise.resolve([]),
    tab === "featured" ? listGames({ mode: "featured", limit: 50 })
      : tab === "today" ? listGames({ mode: "today", limit: 50 })
      : listGames({ mode: tab === "library" ? sort : "weighted", tagIds, cursor: sp.after }),
  ]);

  return (
    <SiteShell active="/">
      {sp.reset && <p className="mb-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">新密码已保存。</p>}

      {!!activities?.length && (
        <div className="mb-4 flex gap-2 overflow-x-auto">
          <span className="shrink-0 rounded-full bg-orange-500 px-2.5 py-1 text-xs font-medium text-white">热门活动</span>
          {activities.map((a) => (
            <a key={a.id} href={a.link_url ?? "#"} className="shrink-0 rounded-full bg-white px-3 py-1 text-sm text-slate-700 ring-1 ring-slate-200 hover:text-blue-600">
              {a.title}
            </a>
          ))}
        </div>
      )}

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => (
          <a key={t.key} href={t.key === "featured" ? "/" : `/?tab=${t.key}`}
            className={`shrink-0 border-b-2 px-4 py-2 text-sm ${tab === t.key ? "border-blue-600 font-semibold text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {t.label}
          </a>
        ))}
      </div>

      {tab === "category" && (
        <div className="mb-4 space-y-2 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          {groups.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-2">
              <span className="w-16 shrink-0 text-sm text-slate-500">{g.name}</span>
              {g.tags.map((t) => {
                const on = tagIds.includes(t.id);
                const nextTags = on ? tagIds.filter((x) => x !== t.id) : [...tagIds, t.id];
                return (
                  <a key={t.id} href={href({ tab: "category" }, { tags: nextTags.join(",") || undefined })}
                    className={`rounded-full px-3 py-1 text-sm ${on ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
                    {t.name}
                  </a>
                );
              })}
            </div>
          ))}
          {!groups.length && <p className="text-sm text-slate-400">还没有分类标签。</p>}
          {tagIds.length > 0 && <a href="/?tab=category" className="inline-block text-sm text-blue-600">清除筛选</a>}
        </div>
      )}

      {tab === "library" && (
        <div className="mb-4 flex flex-wrap gap-2">
          {GAME_SORTS.map((s) => (
            <a key={s.key} href={href({ tab: "library" }, { sort: s.key === "weighted" ? undefined : s.key })}
              className={`rounded-full px-3 py-1 text-sm ${sort === s.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
              {s.label}
            </a>
          ))}
        </div>
      )}

      <GameGrid
        games={list.games}
        empty={tab === "today" ? "今天还没有新上架的游戏。" : tab === "featured" ? "暂时没有推荐，去「游戏库」看看吧。" : "没有符合条件的游戏。"}
      />

      {list.next && (
        <div className="mt-6 text-center">
          <a href={href({ tab, sort: sp.sort, tags: sp.tags }, { after: list.next })}
            className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
            下一页
          </a>
        </div>
      )}
    </SiteShell>
  );
}
