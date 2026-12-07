import { notFound } from "next/navigation";
import { categoryLabel } from "@qingyi/shared";
import { getCurrentUser, publicUrl } from "@/lib/supabase/server";
import { getPost, listComments, type Reply } from "@/lib/forum";
import { deleteComment, deletePost } from "@/lib/forum-actions";
import { SiteShell } from "@/components/site-shell";
import { AuthorLine, PostBody, RichText, ToggleButton } from "@/components/forum-ui";
import { CommentForm } from "@/components/comment-form";
import { CopyLink } from "@/components/copy-link";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const p = await getPost(Number((await params).id));
  return { title: p ? `${p.title} - ${p.game_name} - 青衣游戏` : "青衣游戏" };
}

function CommentBody({ c }: { c: { body: string; image_key: string | null; is_deleted: boolean } }) {
  if (c.is_deleted) return <p className="mt-1 text-sm text-slate-400">该评论已删除</p>;
  return (
    <>
      {c.body && <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-800"><RichText text={c.body} /></p>}
      {c.image_key && (
        <a href={publicUrl(c.image_key)} target="_blank" rel="noreferrer">
          <img src={publicUrl(c.image_key)} alt="" loading="lazy" className="mt-2 max-h-48 rounded-lg" />
        </a>
      )}
    </>
  );
}

export default async function PostPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ after?: string }>;
}) {
  const { id } = await params;
  const { after } = await searchParams;
  const p = await getPost(Number(id));
  if (!p) notFound();
  const [user, { comments, next }] = await Promise.all([getCurrentUser(), listComments(p.id, after)]);
  const back = `/posts/${p.id}`;
  const canWrite = !p.is_deleted && p.game_status === "published";
  const loginHref = `/login?next=${encodeURIComponent(back)}`;

  const actions = (c: { id: number; liked: boolean; like_count: number; is_mine: boolean; is_deleted: boolean }) => !c.is_deleted && (
    <div className="mt-1 flex items-center gap-4 text-xs">
      <ToggleButton kind="comment_like" id={c.id} on={c.liked} count={c.like_count} back={`${back}#c${c.id}`} label="👍" />
      {c.is_mine ? (
        <form action={deleteComment}>
          <input type="hidden" name="post_id" value={p.id} />
          <input type="hidden" name="comment_id" value={c.id} />
          <button className="text-slate-400 hover:text-red-600">删除</button>
        </form>
      ) : user && (
        <a href={`/report?type=comment&id=${c.id}&back=${encodeURIComponent(back)}`} className="text-slate-400 hover:text-red-600">举报</a>
      )}
    </div>
  );

  const replyBox = (parentId: number, name: string) => canWrite && (
    user?.profile ? (
      <details className="mt-1">
        <summary className="cursor-pointer list-none text-xs text-slate-500 hover:text-blue-600">回复</summary>
        <div className="mt-2"><CommentForm postId={p.id} parentId={parentId} placeholder={`回复 ${name}`} compact /></div>
      </details>
    ) : null
  );

  return (
    <SiteShell active="/forum">
      <div className="mx-auto max-w-3xl space-y-4">
        <a href={`/games/${p.game_slug}?tab=forum`} className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-blue-600">
          {p.game_icon && <img src={p.game_icon} alt="" className="h-6 w-6 rounded-md" />}
          ← {p.game_name} 论坛
        </a>

        <article className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <AuthorLine author={p.author} at={p.created_at} edited={!!p.edited_at} size={40} />
          <h1 className="mt-3 text-xl font-bold">
            <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 align-middle text-xs font-normal text-slate-600">{categoryLabel(p.category)}</span>
            {p.title}
          </h1>
          {p.is_deleted ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-400">该帖子已删除</p>
          ) : (
            <div className="mt-4"><PostBody body={p.body} images={p.images} /></div>
          )}
          {!p.is_deleted && (
            <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3">
              <ToggleButton kind="like" id={p.id} on={p.liked} count={p.like_count} back={back} label={p.liked ? "👍 已赞" : "👍 点赞"} />
              <ToggleButton kind="favorite" id={p.id} on={p.favorited} count={p.favorite_count} back={back} label={p.favorited ? "⭐ 已收藏" : "⭐ 收藏"} />
              <CopyLink />
              <span className="ml-auto flex gap-4 text-sm">
                {p.is_mine ? (
                  <>
                    {canWrite && <a href={`/posts/${p.id}/edit`} className="text-slate-500 hover:text-blue-600">编辑</a>}
                    <form action={deletePost}>
                      <input type="hidden" name="post_id" value={p.id} />
                      <button className="text-slate-400 hover:text-red-600">删除</button>
                    </form>
                  </>
                ) : user && (
                  <a href={`/report?type=post&id=${p.id}&back=${encodeURIComponent(back)}`} className="text-slate-400 hover:text-red-600">举报</a>
                )}
              </span>
            </div>
          )}
        </article>

        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-3 font-semibold">评论 {p.comment_count > 0 && p.comment_count}</h2>
          {canWrite ? (
            user?.profile ? <CommentForm postId={p.id} />
              : <a href={loginHref} className="block rounded-lg bg-slate-50 py-3 text-center text-sm text-blue-600">登录后参与评论</a>
          ) : (
            <p className="rounded-lg bg-slate-50 py-3 text-center text-sm text-slate-400">
              {p.is_deleted ? "帖子已删除，不能再评论" : "这款游戏已下架，论坛只能浏览"}
            </p>
          )}

          <ul className="mt-4 divide-y divide-slate-100">
            {comments.map((c) => (
              <li key={c.id} id={`c${c.id}`} className="py-4">
                <AuthorLine author={c.author} at={c.created_at} size={30} />
                <div className="pl-10">
                  <CommentBody c={c} />
                  {actions(c)}
                  {!c.is_deleted && replyBox(c.id, c.author.name)}
                  {c.replies.length > 0 && (
                    <ul className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
                      {c.replies.map((r: Reply) => (
                        <li key={r.id} id={`c${r.id}`}>
                          <AuthorLine author={r.author} at={r.created_at} size={22}
                            extra={r.reply_to && !r.is_deleted ? <span className="text-xs text-slate-400">回复 <span className="text-blue-600">@{r.reply_to}</span></span> : null} />
                          <div className="pl-8">
                            <CommentBody c={r} />
                            {actions(r)}
                            {!r.is_deleted && replyBox(r.id, r.author.name)}
                          </div>
                        </li>
                      ))}
                      {c.reply_count > c.replies.length && (
                        <li className="text-xs text-slate-400">还有 {c.reply_count - c.replies.length} 条回复（暂只显示前 20 条）</li>
                      )}
                    </ul>
                  )}
                </div>
              </li>
            ))}
            {!comments.length && <li className="py-8 text-center text-sm text-slate-400">还没有评论</li>}
          </ul>
          {next && (
            <div className="text-center">
              <a href={`${back}?after=${encodeURIComponent(next)}`} className="inline-block rounded-full bg-slate-100 px-6 py-2 text-sm text-slate-700">更多评论</a>
            </div>
          )}
        </section>
      </div>
    </SiteShell>
  );
}
