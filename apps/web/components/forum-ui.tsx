import { categoryLabel, relativeTime, splitPostBody, POST_SORTS, POST_CATEGORIES, type PostSort } from "@qingyi/shared";
import { authorAvatar, type Author, type PostItem } from "@/lib/forum";
import { toggle } from "@/lib/forum-actions";
import { Avatar } from "./avatar";

/** 作者头像 + 名字；官方账号带「官方」认证标 */
export function AuthorLine({ author, at, edited, size = 32, extra, link = true }: {
  author: Author | null; at: string; edited?: boolean; size?: number; extra?: React.ReactNode; link?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <Avatar url={authorAvatar(author)} n={author?.default_avatar ?? 1} size={size} />
      {link && author?.type === "user" && author.player_code && author.name !== "已注销用户" ? (
        <a href={`/u/${author.player_code}`} className="font-medium text-slate-800 hover:text-blue-600">{author.name}</a>
      ) : link && author?.type === "official" && author.id ? (
        <a href={`/o/${author.id}`} className="font-medium text-slate-800 hover:text-blue-600">{author.name}</a>
      ) : (
        <span className="font-medium text-slate-800">{author?.name ?? "已注销用户"}</span>
      )}
      {author?.type === "official" && <span className="rounded bg-blue-600 px-1.5 text-xs text-white">官方</span>}
      {extra}
      <span className="ml-auto shrink-0 text-xs text-slate-400">{relativeTime(at)}{edited && " · 已编辑"}</span>
    </div>
  );
}

/** 文字里的 @昵称 高亮 */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(@[^\s@，。,.!！?？:：]{2,16})/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith("@") && i % 2 === 1 ? <span key={i} className="text-blue-600">{p}</span> : p))}
    </>
  );
}

/** 帖子正文：[图N] 换成对应图片，没被引用的图片排在最后 */
export function PostBody({ body, images }: { body: string; images: string[] }) {
  const used = new Set<number>();
  const parts = splitPostBody(body);
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-slate-800">
      {parts.map((p, i) => {
        if ("text" in p) return <p key={i} className="whitespace-pre-line break-words"><RichText text={p.text} /></p>;
        const src = images[p.image - 1];
        if (!src) return null;
        used.add(p.image);
        return <a key={i} href={src} target="_blank" rel="noreferrer"><img src={src} alt="" loading="lazy" className="max-h-[70vh] rounded-xl" /></a>;
      })}
      {images.some((_, i) => !used.has(i + 1)) && (
        <div className="grid grid-cols-3 gap-2">
          {images.map((src, i) => used.has(i + 1) ? null : (
            <a key={src} href={src} target="_blank" rel="noreferrer">
              <img src={src} alt="" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function PostList({ posts, showGame }: { posts: PostItem[]; showGame: boolean }) {
  if (!posts.length) return <p className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400 ring-1 ring-slate-200">还没有帖子，来发第一帖吧。</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
      {posts.map((p) => (
        <li key={p.id}>
          <a href={`/posts/${p.id}`} className="block p-4 hover:bg-slate-50">
            <AuthorLine author={p.author} at={p.created_at} size={28} link={false}
              extra={showGame ? <span className="truncate text-xs text-slate-400">· {p.game_name}</span> : null} />
            <h3 className="mt-2 font-semibold">
              <span className={`mr-1.5 rounded px-1.5 py-0.5 text-xs font-normal ${p.category === "announcement" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`}>
                {categoryLabel(p.category)}
              </span>
              {p.title}
            </h3>
            {p.excerpt && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{p.excerpt}</p>}
            {p.images.length > 0 && (
              <div className="mt-2 grid max-w-md grid-cols-3 gap-1.5">
                {p.images.map((src) => <img key={src} src={src} alt="" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />)}
              </div>
            )}
            <div className="mt-2 flex gap-4 text-xs text-slate-400">
              <span>👍 {p.like_count}</span>
              <span>💬 {p.comment_count}</span>
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** 排序 + 分类筛选 */
export function PostFilters({ base, sort, category }: { base: string; sort: PostSort; category: string | null }) {
  const url = (s: string, c: string | null) => {
    const u = new URL(base, "http://x");
    if (s !== "hot") u.searchParams.set("sort", s);
    if (c) u.searchParams.set("cat", c);
    return u.pathname + u.search;
  };
  return (
    <div className="mb-3 space-y-2">
      <div className="flex gap-1 overflow-x-auto">
        {POST_SORTS.map((s) => (
          <a key={s.key} href={url(s.key, category)}
            className={`shrink-0 rounded-full px-3 py-1 text-sm ${sort === s.key ? "bg-blue-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            {s.label}
          </a>
        ))}
      </div>
      <div className="flex gap-1 overflow-x-auto text-xs">
        {[{ key: null, label: "全部" }, ...POST_CATEGORIES].map((c) => (
          <a key={c.key ?? "all"} href={url(sort, c.key)}
            className={`shrink-0 rounded px-2 py-1 ${category === c.key ? "bg-blue-50 font-medium text-blue-700" : "text-slate-500 hover:text-slate-800"}`}>
            {c.label}
          </a>
        ))}
      </div>
    </div>
  );
}

/** 点赞、收藏按钮（表单提交，不依赖 JavaScript） */
export function ToggleButton({ kind, id, on, count, back, label }: {
  kind: "like" | "favorite" | "comment_like"; id: number; on: boolean; count: number; back: string; label: string;
}) {
  return (
    <form action={toggle} className="inline">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      <button className={`text-sm ${on ? "font-medium text-blue-600" : "text-slate-500 hover:text-blue-600"}`}>
        {label} {count > 0 ? count : ""}
      </button>
    </form>
  );
}
