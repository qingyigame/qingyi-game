import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { GAME_BUTTON_LABEL, detectDevice, noticeText, orderDownloads } from "@qingyi/shared";
import { createClient, publicUrl } from "@/lib/supabase/server";
import { GameNotices } from "@/components/game-landing/notices";
import { TrackedLink } from "@/components/game-landing/tracked-link";

export const dynamic = "force-dynamic";

// 游戏专属页（设计文档 2026-12-07）：一屏、全屏封面、下载按钮、公告。评分、评价、论坛不在这一页显示。
const GAME_COLS =
  "id, slug, name, icon_media_id, cover_media_id, version_info, android_url, ios_url, pc_url, register_url, player_center_url, status, release_at";

function fmtDate(iso: string) {
  return new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("games").select("name, summary").eq("slug", slug).maybeSingle();
  return data ? { title: `${data.name} - 青衣游戏`, description: data.summary } : { title: "青衣游戏" };
}

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: g } = await supabase.from("games").select(GAME_COLS).eq("slug", slug).maybeSingle();
  if (!g || (g.status !== "published" && g.status !== "unpublished")) notFound();
  const offline = g.status === "unpublished";

  const ids = [g.icon_media_id, g.cover_media_id].filter(Boolean) as string[];
  const [{ data: media }, { data: tags }, { data: rows }, h] = await Promise.all([
    ids.length ? supabase.from("media").select("id, object_key").in("id", ids) : Promise.resolve({ data: [] as { id: string; object_key: string }[] }),
    supabase.from("game_tags").select("tags(name, is_active, sort)").eq("game_id", g.id),
    supabase.from("activities").select("id, title, body, created_at").eq("game_id", g.id)
      .order("sort").order("created_at", { ascending: false }),
    headers(),
  ]);
  const url = new Map((media ?? []).map((m) => [m.id, publicUrl(m.object_key)]));
  const icon = g.icon_media_id ? url.get(g.icon_media_id) : undefined;
  const cover = g.cover_media_id ? url.get(g.cover_media_id) : undefined;
  const tagNames = ((tags ?? []) as unknown as { tags: { name: string; is_active: boolean; sort: number } | null }[])
    .map((t) => t.tags).filter((t) => t?.is_active).sort((a, b) => a!.sort - b!.sort).map((t) => t!.name);
  const notices = (rows ?? []).map((a) => ({ id: a.id, title: a.title, text: noticeText(a.body), date: fmtDate(a.created_at) }));

  const device = detectDevice(h.get("user-agent") ?? "");
  const clickDevice = device === "desktop" ? "desktop" : "mobile";
  const downloads = offline ? [] : orderDownloads(device, { android: g.android_url, ios: g.ios_url, pc: g.pc_url });
  const smalls = offline ? [] : ([["register", g.register_url], ["player_center", g.player_center_url]] as const)
    .filter(([, href]) => href).map(([button, href]) => ({ button, href: href! }));
  const meta = [g.version_info && `版本 ${g.version_info}`, g.release_at && `${fmtDate(g.release_at)} 上架`].filter(Boolean).join(" · ");

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-slate-950 text-white">
      {cover && (
        <img src={cover} alt="" fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover motion-safe:animate-[landing-zoom_30s_ease-out_forwards]" />
      )}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,.4),transparent_30%,transparent_50%,rgb(2,6,23)_100%)]" />

      <header className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <a href="/" className="order-1 shrink-0 text-sm opacity-85 hover:opacity-100">← 青衣游戏</a>
        <GameNotices notices={notices} />
      </header>

      <section className="relative z-10 mt-auto flex flex-col items-center gap-3 px-4 pb-10 text-center">
        {icon && <img src={icon} alt="" className="h-14 w-14 rounded-2xl shadow-lg md:h-20 md:w-20" />}
        <h1 className="text-3xl font-extrabold tracking-wider [text-shadow:0_2px_10px_rgba(0,0,0,.5)] md:text-5xl">{g.name}</h1>
        {tagNames.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {tagNames.map((t) => <span key={t} className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs">{t}</span>)}
          </div>
        )}

        {offline ? (
          <p className="rounded-lg bg-black/50 px-4 py-2 text-sm">这款游戏已下架</p>
        ) : (
          <>
            {downloads.length > 0 && (
              <div className="flex w-full max-w-md flex-wrap justify-center gap-2 md:max-w-none">
                {downloads.map((d) => (
                  <TrackedLink key={d.button} href={d.href} gameId={g.id} button={d.button} device={clickDevice}
                    className={d.primary
                      ? "min-w-40 flex-1 rounded-lg bg-amber-500 px-6 py-3 text-center font-bold text-slate-950 shadow-lg shadow-amber-500/40 hover:bg-amber-400 md:flex-none"
                      : "flex-1 rounded-lg border border-white/45 bg-white/10 px-4 py-2 text-center text-sm font-semibold hover:bg-white/20 md:flex-none md:self-center"}>
                    {GAME_BUTTON_LABEL[d.button]}
                  </TrackedLink>
                ))}
              </div>
            )}
            {smalls.length > 0 && (
              <div className="flex gap-2">
                {smalls.map((s) => (
                  <TrackedLink key={s.button} href={s.href} gameId={g.id} button={s.button} device={clickDevice}
                    className="rounded-lg border border-white/45 px-4 py-1.5 text-sm hover:bg-white/10">
                    {GAME_BUTTON_LABEL[s.button]}
                  </TrackedLink>
                ))}
              </div>
            )}
          </>
        )}
        {meta && <p className="text-xs opacity-60">{meta}</p>}
      </section>
    </main>
  );
}
