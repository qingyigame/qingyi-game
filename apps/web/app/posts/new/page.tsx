import { notFound, redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { SiteShell } from "@/components/site-shell";
import { PostEditor } from "@/components/post-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "发帖 - 青衣游戏" };

export default async function NewPost({ searchParams }: { searchParams: Promise<{ game?: string }> }) {
  const { game } = await searchParams;
  const gameId = Number(game);
  if (!Number.isSafeInteger(gameId) || gameId <= 0) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/posts/new?game=${gameId}`)}`);
  if (!user.profile) redirect("/onboarding");
  const supabase = await createClient();
  const { data: g } = await supabase.from("games").select("id, slug, name, status").eq("id", gameId).maybeSingle();
  if (!g || (g.status !== "published" && g.status !== "unpublished")) notFound();
  return (
    <SiteShell active="/forum">
      <div className="mx-auto max-w-3xl">
        <a href={`/games/${g.slug}?tab=forum`} className="text-sm text-slate-500 hover:text-blue-600">← {g.name} 论坛</a>
        <h1 className="mb-4 mt-2 text-xl font-bold">发帖</h1>
        {g.status === "published"
          ? <PostEditor gameId={g.id} />
          : <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">这款游戏已下架，论坛只能浏览。</p>}
      </div>
    </SiteShell>
  );
}
