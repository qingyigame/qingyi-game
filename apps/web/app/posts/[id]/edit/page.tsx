import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { getPost } from "@/lib/forum";
import { SiteShell } from "@/components/site-shell";
import { PostEditor } from "@/components/post-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "编辑帖子 - 青衣游戏" };

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/posts/${id}/edit`)}`);
  const p = await getPost(Number(id));
  if (!p || p.is_deleted || !p.is_mine) notFound();
  return (
    <SiteShell active="/forum">
      <div className="mx-auto max-w-3xl">
        <a href={`/posts/${p.id}`} className="text-sm text-slate-500 hover:text-blue-600">← 返回帖子</a>
        <h1 className="mb-4 mt-2 text-xl font-bold">编辑帖子</h1>
        <PostEditor gameId={p.game_id} postId={p.id} initial={{
          category: p.category, title: p.title, body: p.body,
          images: p.media_ids.map((mid, i) => ({ id: mid, url: p.images[i] })),
        }} />
      </div>
    </SiteShell>
  );
}
