import { POST_SORTS, POST_CATEGORIES, type PostSort } from "@qingyi/shared";
import { listGames } from "@/lib/games";
import { listPosts } from "@/lib/forum";
import { SiteShell } from "@/components/site-shell";
import { PostFilters, PostList } from "@/components/forum-ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "论坛 - 青衣游戏" };

type SP = { sort?: string; cat?: string; after?: string };

/** 论坛首页：所有上架游戏的帖子混排；顶部游戏头像切换到单个游戏的论坛 */
export default async function ForumHome({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const sort: PostSort = POST_SORTS.some((s) => s.key === sp.sort) ? (sp.sort as PostSort) : "hot";
  const cat = POST_CATEGORIES.some((c) => c.key === sp.cat) ? sp.cat! : null;
  const [{ games }, { posts, next }] = await Promise.all([
    listGames({ mode: "weighted", limit: 30 }),
    listPosts({ sort, category: cat, cursor: sp.after }),
  ]);
  const base = `/forum${sort !== "hot" || cat ? `?${new URLSearchParams({ ...(sort !== "hot" && { sort }), ...(cat && { cat }) })}` : ""}`;

  return (
    <SiteShell active="/forum">
      <div className="mb-4 flex gap-3 overflow-x-auto pb-1">
        <span className="flex w-14 shrink-0 flex-col items-center gap-1">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-sm font-bold text-white">全部</span>
          <span className="text-xs font-medium text-blue-700">综合</span>
        </span>
        {games.map((g) => (
          <a key={g.id} href={`/games/${g.slug}?tab=forum`} className="flex w-14 shrink-0 flex-col items-center gap-1">
            <span className="h-12 w-12 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
              {g.icon && <img src={g.icon} alt="" className="h-full w-full object-cover" />}
            </span>
            <span className="w-full truncate text-center text-xs text-slate-600">{g.name}</span>
          </a>
        ))}
      </div>
      <PostFilters base="/forum" sort={sort} category={cat} />
      <PostList posts={posts} showGame />
      {next && (
        <div className="mt-4 text-center">
          <a href={`${base}${base.includes("?") ? "&" : "?"}after=${encodeURIComponent(next)}`}
            className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">下一页</a>
        </div>
      )}
      <p className="mt-4 text-center text-xs text-slate-400">想发帖？先点上面的游戏，进入它的论坛。</p>
    </SiteShell>
  );
}
