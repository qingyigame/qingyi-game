import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { averageRating, detectDevice, ratingLabel, POST_CATEGORIES, POST_SORTS, type GameButton, type PostSort } from "@qingyi/shared";
import { createClient, getCurrentUser, publicUrl } from "@/lib/supabase/server";
import { deleteMyReview } from "@/lib/game-actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";
import { ReviewForm } from "@/components/review-form";
import { PostFilters, PostList } from "@/components/forum-ui";
import { listPosts, type PostItem } from "@/lib/forum";
import { TrackedLink } from "@/components/game-landing/tracked-link";
import { InviteRegisterButton } from "@/components/game-landing/invite-register";
import { CopyCode } from "@/components/copy-code";

export const dynamic = "force-dynamic";

const GAME_COLS =
  "id, slug, name, summary, description, icon_media_id, cover_media_id, banner_media_ids, screenshot_media_ids, developer, publisher, version_info, android_url, ios_url, pc_url, register_url, register_invite_code, player_center_url, status, release_at, rating_sum, rating_count";

type ReviewRow = {
  id: number; user_id: string; rating: number; content: string; created_at: string; updated_at: string;
  profiles: { nickname: string; player_code: string; default_avatar: number | null; deleted_at: string | null;
              avatar: { object_key: string } | null } | null;
};

function fmtDate(iso: string) {
  return new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 北京时间 YYYY-MM-DD HH:mm */
function fmtDateTime(iso: string) {
  return new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("games").select("name, summary").eq("slug", slug).maybeSingle();
  return data ? { title: `${data.name} - 青衣游戏`, description: data.summary } : { title: "青衣游戏" };
}

export default async function GamePage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; after?: string; sort?: string; cat?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab = sp.tab === "reviews" || sp.tab === "forum" || sp.tab === "codes" ? sp.tab : "detail";
  const supabase = await createClient();
  const { data: g } = await supabase.from("games").select(GAME_COLS).eq("slug", slug).maybeSingle();
  if (!g || (g.status !== "published" && g.status !== "unpublished")) notFound();
  const readOnly = g.status === "unpublished";

  const ids = [g.icon_media_id, g.cover_media_id, ...g.banner_media_ids, ...g.screenshot_media_ids].filter(Boolean) as string[];
  const [{ data: media }, { data: tags }, user, { data: official }, { data: codeRows }] = await Promise.all([
    ids.length ? supabase.from("media").select("id, object_key").in("id", ids) : Promise.resolve({ data: [] as { id: string; object_key: string }[] }),
    supabase.from("game_tags").select("tags(name, is_active, sort)").eq("game_id", g.id),
    getCurrentUser(),
    supabase.from("official_accounts").select("id, name").eq("game_id", g.id).maybeSingle(),
    // 兑换码：数据库只放行可用的码（上架、未删、未过期、游戏已上架）；快过期的在前，长期有效的在后
    supabase.from("redeem_codes").select("id, code, reward, expires_at").eq("game_id", g.id)
      .order("expires_at", { ascending: true, nullsFirst: false }).order("id", { ascending: false }),
  ]);
  const codes = codeRows ?? [];
  const url = new Map((media ?? []).map((m) => [m.id, publicUrl(m.object_key)]));
  const banners = (g.banner_media_ids as string[]).map((i) => url.get(i)).filter(Boolean) as string[];
  const shots = (g.screenshot_media_ids as string[]).map((i) => url.get(i)).filter(Boolean) as string[];
  const icon = g.icon_media_id ? url.get(g.icon_media_id) : undefined;
  const cover = g.cover_media_id ? url.get(g.cover_media_id) : undefined;
  const tagNames = ((tags ?? []) as unknown as { tags: { name: string; is_active: boolean; sort: number } | null }[])
    .map((t) => t.tags).filter((t) => t?.is_active).sort((a, b) => a!.sort - b!.sort).map((t) => t!.name);
  const avg = averageRating(g.rating_sum, g.rating_count);

  // 评价（游标：created_at|id）
  let reviews: ReviewRow[] = [];
  let mine: ReviewRow | null = null;
  let next: string | null = null;
  if (tab === "reviews") {
    let q = supabase
      .from("game_reviews")
      .select("id, user_id, rating, content, created_at, updated_at, profiles(nickname, player_code, default_avatar, deleted_at, avatar:media!profiles_avatar_media_id_fkey(object_key))")
      .eq("game_id", g.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(20);
    if (sp.after) {
      const [at, id] = sp.after.split("|");
      if (at && Number(id)) q = q.or(`created_at.lt."${at}",and(created_at.eq."${at}",id.lt.${Number(id)})`);
    }
    const { data } = await q;
    reviews = (data ?? []) as unknown as ReviewRow[];
    if (reviews.length === 20) next = `${reviews[19].created_at}|${reviews[19].id}`;
    if (user?.profile) {
      const { data: m } = await supabase.from("game_reviews").select("id, user_id, rating, content, created_at, updated_at")
        .eq("game_id", g.id).eq("user_id", user.id).is("deleted_at", null).maybeSingle();
      mine = (m as ReviewRow | null) ?? null;
    }
  }

  // 论坛（游标：sort_value|id）
  const sort: PostSort = POST_SORTS.some((s) => s.key === sp.sort) ? (sp.sort as PostSort) : "hot";
  const cat = POST_CATEGORIES.some((c) => c.key === sp.cat) ? sp.cat! : null;
  let posts: PostItem[] = [];
  let nextPosts: string | null = null;
  if (tab === "forum") {
    ({ posts, next: nextPosts } = await listPosts({ gameId: g.id, sort, category: cat, cursor: sp.after }));
  }
  const forumBase = `/games/${g.slug}?${new URLSearchParams({ tab: "forum", ...(sort !== "hot" && { sort }), ...(cat && { cat }) })}`;

  const allButtons: { href: string | null; label: string; primary: boolean; button: GameButton }[] = [
    { href: g.android_url, label: "安卓下载", primary: true, button: "android" },
    { href: g.ios_url, label: "iOS 下载", primary: true, button: "ios" },
    { href: g.pc_url, label: "PC 下载", primary: true, button: "pc" },
    { href: g.register_url, label: "注册", primary: false, button: "register" },
    { href: g.player_center_url, label: "玩家中心", primary: false, button: "player_center" },
  ];
  const buttons = allButtons.filter((b) => b.href);
  // 底部按钮的点击照样记到 game_link_clicks，后台「按钮点击数」能看到
  const clickDevice = detectDevice((await headers()).get("user-agent") ?? "") === "desktop" ? "desktop" : "mobile";

  const TABS = [
    { key: "detail", label: "详情" },
    { key: "reviews", label: `评价${g.rating_count ? ` ${g.rating_count}` : ""}` },
    { key: "forum", label: "论坛" },
    { key: "codes", label: `兑换码${codes.length ? ` ${codes.length}` : ""}` },
  ];

  return (
    <SiteShell active="/">
      <div className={buttons.length ? "pb-16" : ""}>
        {(banners.length > 0 || cover) && (
          <div className="-mx-4 mb-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 md:mx-0 md:px-0">
            {(banners.length ? banners : [cover!]).map((b) => (
              <img key={b} src={b} alt="" className="aspect-video w-[88%] shrink-0 snap-center rounded-2xl object-cover md:w-[70%]" />
            ))}
          </div>
        )}

        <div className="mb-4 flex items-center gap-4">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
            {icon && <img src={icon} alt="" className="h-full w-full object-cover" />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold md:text-2xl">{g.name}</h1>
            {official && (
              <a href={`/o/${official.id}`} className="mt-0.5 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                <span className="rounded bg-blue-600 px-1 text-white">官方</span>{official.name}
              </a>
            )}
            <div className="mt-1 flex flex-wrap gap-1">
              {tagNames.map((t) => <span key={t} className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{t}</span>)}
            </div>
          </div>
          <div className="shrink-0 text-center">
            {avg === null ? <div className="text-sm text-slate-400">暂无评分</div> : (
              <>
                <div className="text-3xl font-bold text-amber-500">{avg.toFixed(1)}</div>
                <div className="text-xs text-slate-500">{ratingLabel(avg)} · {g.rating_count} 人评</div>
              </>
            )}
          </div>
        </div>

        {readOnly && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">这款游戏已下架，只能查看，不能评价和发帖。</p>}

        <div className="mb-4 flex border-b border-slate-200">
          {TABS.map((t) => (
            <a key={t.key} href={t.key === "detail" ? `/games/${g.slug}` : `/games/${g.slug}?tab=${t.key}`}
              className={`border-b-2 px-5 py-2 text-sm ${tab === t.key ? "border-blue-600 font-semibold text-blue-700" : "border-transparent text-slate-500"}`}>
              {t.label}
            </a>
          ))}
        </div>

        {tab === "detail" && (
          <div className="space-y-4">
            {(g.developer || g.publisher || g.version_info || g.release_at) && (
              <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 text-sm ring-1 ring-slate-200 md:grid-cols-4">
                {g.developer && <div><dt className="text-slate-400">开发商</dt><dd>{g.developer}</dd></div>}
                {g.publisher && <div><dt className="text-slate-400">发行商</dt><dd>{g.publisher}</dd></div>}
                {g.version_info && <div><dt className="text-slate-400">版本</dt><dd>{g.version_info}</dd></div>}
                {g.release_at && <div><dt className="text-slate-400">上架时间</dt><dd>{fmtDate(g.release_at)}</dd></div>}
              </dl>
            )}
            {g.description && (
              <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                <h2 className="mb-2 font-semibold">游戏介绍</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{g.description}</p>
              </section>
            )}
            {shots.length > 0 && (
              <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                <h2 className="mb-2 font-semibold">游戏截图</h2>
                <div className="flex gap-3 overflow-x-auto">
                  {shots.map((s) => (
                    <a key={s} href={s} target="_blank" rel="noreferrer" className="shrink-0">
                      <img src={s} alt="" loading="lazy" className="h-56 rounded-xl object-cover" />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {tab === "reviews" && (
          <div className="space-y-4">
            {!readOnly && (user?.profile ? (
              <>
                <ReviewForm gameId={g.id} slug={g.slug} mine={mine ? { rating: mine.rating, content: mine.content } : null} />
                {mine && (
                  <form action={deleteMyReview} className="-mt-2 text-right">
                    <input type="hidden" name="slug" value={g.slug} />
                    <input type="hidden" name="review_id" value={mine.id} />
                    <button className="text-sm text-slate-400 hover:text-red-600">删除我的评价</button>
                  </form>
                )}
              </>
            ) : (
              <a href={`/login?next=${encodeURIComponent(`/games/${g.slug}?tab=reviews`)}`}
                className="block rounded-2xl bg-white p-4 text-center text-sm text-blue-600 ring-1 ring-slate-200">
                登录后打分和评价
              </a>
            ))}
            <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
              {reviews.map((r) => {
                const p = r.profiles;
                const gone = !p || p.deleted_at;
                return (
                  <li key={r.id} className="flex gap-3 p-4">
                    <Avatar url={!gone && p?.avatar ? publicUrl(p.avatar.object_key) : null} n={p?.default_avatar ?? 1} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-medium">{gone ? "已注销用户" : p!.nickname}</span>
                        <span className="rounded bg-amber-50 px-1.5 text-xs font-semibold text-amber-600">{r.rating} 分</span>
                        <span className="ml-auto text-xs text-slate-400">{fmtDate(r.created_at)}{r.updated_at !== r.created_at && " 已修改"}</span>
                      </div>
                      {r.content && <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-700">{r.content}</p>}
                    </div>
                  </li>
                );
              })}
              {!reviews.length && <li className="p-10 text-center text-sm text-slate-400">还没有评价，来做第一个吧。</li>}
            </ul>
            {next && (
              <div className="text-center">
                <a href={`/games/${g.slug}?tab=reviews&after=${encodeURIComponent(next)}`}
                  className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">下一页</a>
              </div>
            )}
          </div>
        )}

        {tab === "codes" && (
          <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
            {codes.map((c) => (
              <li key={c.id} className="p-4">
                <CopyCode code={c.code} />
                <div className="mt-1 flex flex-wrap gap-x-3 text-sm">
                  {c.reward && <span className="whitespace-pre-line text-slate-700">{c.reward}</span>}
                  <span className="text-slate-400">{c.expires_at ? `有效期至 ${fmtDateTime(c.expires_at)}` : "长期有效"}</span>
                </div>
              </li>
            ))}
            {!codes.length && <li className="p-10 text-center text-sm text-slate-400">暂时没有可用的兑换码</li>}
          </ul>
        )}

        {tab === "forum" && (
          <div>
            {!readOnly && (
              <a href={user ? `/posts/new?game=${g.id}` : `/login?next=${encodeURIComponent(`/posts/new?game=${g.id}`)}`}
                className="mb-3 block rounded-2xl bg-blue-600 py-2.5 text-center text-sm font-medium text-white hover:bg-blue-700">
                ✏️ 发帖
              </a>
            )}
            <PostFilters base={`/games/${g.slug}?tab=forum`} sort={sort} category={cat} />
            <PostList posts={posts} showGame={false} />
            {nextPosts && (
              <div className="mt-4 text-center">
                <a href={`${forumBase}&after=${encodeURIComponent(nextPosts)}`}
                  className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">下一页</a>
              </div>
            )}
          </div>
        )}
      </div>

      {buttons.length > 0 && (
        <div className="fixed inset-x-0 bottom-14 z-10 border-t border-slate-200 bg-white/95 backdrop-blur md:bottom-0">
          <div className="mx-auto flex max-w-6xl gap-2 px-4 py-2">
            {buttons.map((b) => b.button === "register" && g.register_invite_code ? (
              <InviteRegisterButton key={b.label} href={b.href!} code={g.register_invite_code} gameId={g.id} device={clickDevice}
                className="flex-1 rounded-lg bg-slate-100 py-2 text-center text-sm font-medium text-slate-700 hover:bg-slate-200" />
            ) : (
              <TrackedLink key={b.label} href={b.href!} gameId={g.id} button={b.button} device={clickDevice}
                className={`flex-1 rounded-lg py-2 text-center text-sm font-medium ${b.primary ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
                {b.label}
              </TrackedLink>
            ))}
          </div>
        </div>
      )}
    </SiteShell>
  );
}
