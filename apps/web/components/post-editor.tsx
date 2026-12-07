"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { POST_BODY_MAX, POST_CATEGORIES, POST_IMAGES_MAX, POST_TITLE_MAX } from "@qingyi/shared";
import { savePost } from "@/lib/forum-actions";
import { uploadPostImage } from "@/lib/upload-client";

type Img = { id: string; url: string };

function Submit({ editing, busy }: { editing: boolean; busy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending || busy} className="rounded-lg bg-blue-600 px-6 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
      {pending ? "请稍候…" : editing ? "保存修改" : "发布"}
    </button>
  );
}

/** 发帖 / 编辑帖子。图片最多 9 张，可在正文光标处插入 [图N] 指定位置 */
export function PostEditor({ gameId, postId, initial }: {
  gameId: number; postId?: number;
  initial?: { category: string; title: string; body: string; images: Img[] };
}) {
  const [state, action] = useActionState(savePost, undefined);
  const [images, setImages] = useState<Img[]>(initial?.images ?? []);
  const [body, setBody] = useState(initial?.body ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientKey] = useState(() => crypto.randomUUID());
  const textRef = useRef<HTMLTextAreaElement>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, POST_IMAGES_MAX - images.length);
    setBusy(true);
    setErr(null);
    try {
      for (const f of list) {
        const img = await uploadPostImage(f);
        setImages((xs) => [...xs, img]);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "上传失败");
    } finally {
      setBusy(false);
    }
  }

  function insertTag(n: number) {
    const el = textRef.current;
    const tag = `[图${n}]`;
    const at = el?.selectionStart ?? body.length;
    setBody(body.slice(0, at) + tag + body.slice(at));
  }

  function remove(i: number) {
    setImages((xs) => xs.filter((_, j) => j !== i));
    // 删掉第 i+1 张后，后面的编号往前挪
    setBody((b) => b.replace(/\[图([1-9])\]/g, (m, d) => {
      const n = Number(d);
      return n === i + 1 ? "" : n > i + 1 ? `[图${n - 1}]` : m;
    }));
  }

  return (
    <form action={action} className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <input type="hidden" name="game_id" value={gameId} />
      {postId && <input type="hidden" name="post_id" value={postId} />}
      <input type="hidden" name="client_key" value={clientKey} />
      <input type="hidden" name="media_ids" value={images.map((x) => x.id).join(",")} />

      <div className="flex flex-wrap gap-2">
        {POST_CATEGORIES.filter((c) => !c.officialOnly).map((c) => (
          <label key={c.key} className="cursor-pointer">
            <input type="radio" name="category" value={c.key} defaultChecked={(initial?.category ?? "general") === c.key} className="peer sr-only" />
            <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600 peer-checked:bg-blue-600 peer-checked:text-white">{c.label}</span>
          </label>
        ))}
      </div>

      <div>
        <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={POST_TITLE_MAX} required
          placeholder="标题" className="w-full border-b border-slate-200 py-2 text-lg font-semibold outline-none focus:border-blue-500" />
        <div className="mt-1 text-right text-xs text-slate-400">{title.length}/{POST_TITLE_MAX}</div>
      </div>

      <div>
        <textarea ref={textRef} name="body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={POST_BODY_MAX} rows={10}
          placeholder="正文（可 @昵称 提到别人，最多 5 人）"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        <div className="text-right text-xs text-slate-400">{body.length}/{POST_BODY_MAX}</div>
      </div>

      <div>
        <div className="mb-2 text-sm text-slate-600">图片 {images.length}/{POST_IMAGES_MAX}<span className="ml-2 text-xs text-slate-400">点「插入」把图片放到正文光标处，不插入的排在最后</span></div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {images.map((img, i) => (
            <div key={img.id} className="relative">
              <img src={img.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
              <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-xs text-white">图{i + 1}</span>
              <div className="absolute inset-x-1 bottom-1 flex justify-between">
                <button type="button" onClick={() => insertTag(i + 1)} className="rounded bg-white/90 px-1.5 text-xs text-blue-700">插入</button>
                <button type="button" onClick={() => remove(i)} className="rounded bg-white/90 px-1.5 text-xs text-red-600">删除</button>
              </div>
            </div>
          ))}
          {images.length < POST_IMAGES_MAX && (
            <label className="flex aspect-square cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-2xl text-slate-400 hover:border-blue-400">
              {busy ? <span className="text-sm">上传中…</span> : "+"}
              <input type="file" accept="image/webp,image/jpeg,image/png,image/gif" multiple className="hidden" disabled={busy}
                onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </div>

      {(err || state?.error) && <p className="text-sm text-red-600">{err ?? state?.error}</p>}
      <Submit editing={!!postId} busy={busy} />
    </form>
  );
}
