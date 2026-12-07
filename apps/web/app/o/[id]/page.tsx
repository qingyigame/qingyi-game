import { notFound } from "next/navigation";
import { categoryLabel, relativeTime } from "@qingyi/shared";
import { createClient, getCurrentUser, publicUrl } from "@/lib/supabase/server";
import { officialFollow } from "@/lib/social-actions";
import { SiteShell } from "@/components/site-shell";

export const dynamic = "force-dynamic";

type Official = {
  id: number; name: string; avatar_key: string | null; follower_count: number; post_count: number;
  game_id: number; game_name: string; game_slug: string; game_status: string; i_follow: boolean;
};
type Post = {
  id: number; category: string; title: string; excerpt: string; image_keys: string[];
  like_count: number; comment_count: number; created_at: string; edited_at: string | null;
};

async function load(id: number) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_official_account", { p_id: id });
  return (data as Official[] | null)?.[0] ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const o = await load(Number((await params).id));
  return { title: o ? `${o.name} - 青衣游戏` : "青衣游戏" };
}

/** 游戏官方账号主页：可关注、看它发的帖子；官方账号不能私信（Q14） */
export default async function OfficialPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ after?: string; error?: string }>;
}) {
  const id = Number((await params).id);
  const sp = await searchParams;
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [o, user] = await Promise.all([load(id), getCurrentUser()]);
  if (!o) notFound();
  const supabase = await createClient();
  const [at, aid] = (sp.after ?? "").split("|");
  const { data } = await supabase.rpc("list_official_posts", { p_id: id, p_after_at: at || null, p_after_id: Number(aid) || null });
  const posts = (data ?? []) as Post[];
  const next = posts.length === 20 ? `${posts[19].created_at}|${posts[19].id}` : null;

  return (
    <SiteShell active="/forum">
      <div className="mx-auto max-w-2xl space-y-4">
        {sp.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="flex items-center gap-4">
            <div className="shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200" style={{ width: 72, height: 72 }}>
              {o.avatar_key && <img src={publicUrl(o.avatar_key)} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">{o.name}</h1>
                <span className="rounded bg-blue-600 px-1.5 text-xs text-white">官方</span>
              </div>
              <a href={`/games/${o.game_slug}`} className="text-sm text-blue-600 hover:underline">《{o.game_name}》官方账号</a>
              {o.game_status === "unpublished" && <span className="ml-2 text-xs text-amber-600">游戏已下架</span>}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-6">
            <div className="text-center"><div className="text-lg font-semibold">{o.follower_count}</div><div className="text-xs text-slate-500">粉丝</div></div>
            <div className="text-center"><div className="text-lg font-semibold">{o.post_count}</div><div className="text-xs text-slate-500">帖子</div></div>
            <div className="ml-auto flex gap-2">
              {user?.profile ? (
                <form action={officialFollow}>
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="op" value={o.i_follow ? "unfollow" : "follow"} />
                  <button className={`rounded-lg px-4 py-1.5 text-sm ${o.i_follow ? "bg-slate-100 text-slate-700" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
                    {o.i_follow ? "已关注" : "关注"}
                  </button>
                </form>
              ) : (
                <a href={`/login?next=${encodeURIComponent(`/o/${o.id}`)}`} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm text-white">登录后关注</a>
              )}
              <a href={`/games/${o.game_slug}?tab=forum`} className="rounded-lg bg-slate-100 px-4 py-1.5 text-sm text-slate-700">进入论坛</a>
            </div>
          </div>
        </section>

        <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
          {posts.map((p) => (
            <li key={p.id}>
              <a href={`/posts/${p.id}`} className="block p-4 hover:bg-slate-50">
                <h3 className="font-semibold">
                  <span className={`mr-1.5 rounded px-1.5 py-0.5 text-xs font-normal ${p.category === "announcement" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`}>
                    {categoryLabel(p.category)}
                  </span>
                  {p.title}
                </h3>
                {p.excerpt && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{p.excerpt}</p>}
                {p.image_keys.length > 0 && (
                  <div className="mt-2 grid max-w-md grid-cols-3 gap-1.5">
                    {p.image_keys.map((k) => <img key={k} src={publicUrl(k)} alt="" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />)}
                  </div>
                )}
                <div className="mt-2 flex gap-4 text-xs text-slate-400">
                  <span>{relativeTime(p.created_at)}{p.edited_at && " · 已编辑"}</span>
                  <span>👍 {p.like_count}</span>
                  <span>💬 {p.comment_count}</span>
                </div>
              </a>
            </li>
          ))}
          {!posts.length && <li className="py-16 text-center text-sm text-slate-400">官方还没有发帖</li>}
        </ul>
        {next && (
          <div className="text-center">
            <a href={`/o/${o.id}?after=${encodeURIComponent(next)}`} className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">下一页</a>
          </div>
        )}
      </div>
    </SiteShell>
  );
}
