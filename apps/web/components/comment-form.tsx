"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { COMMENT_BODY_MAX } from "@qingyi/shared";
import { saveComment } from "@/lib/forum-actions";
import { uploadPostImage } from "@/lib/upload-client";

function Submit({ busy }: { busy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending || busy} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-60">
      {pending ? "发送中…" : "发送"}
    </button>
  );
}

/** 评论 / 回复。评论可带 1 张图 */
export function CommentForm({ postId, parentId, placeholder, compact }: {
  postId: number; parentId?: number; placeholder?: string; compact?: boolean;
}) {
  const [state, action] = useActionState(saveComment, undefined);
  const [img, setImg] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      setImg(await uploadPostImage(f));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "上传失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="post_id" value={postId} />
      {parentId && <input type="hidden" name="parent_id" value={parentId} />}
      <input type="hidden" name="media_ids" value={img?.id ?? ""} />
      <textarea name="body" maxLength={COMMENT_BODY_MAX} rows={compact ? 2 : 3} placeholder={placeholder ?? "写评论…"}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
      {img && (
        <div className="relative inline-block">
          <img src={img.url} alt="" className="h-20 w-20 rounded-lg object-cover" />
          <button type="button" onClick={() => setImg(null)} className="absolute -right-2 -top-2 h-5 w-5 rounded-full bg-slate-700 text-xs text-white">×</button>
        </div>
      )}
      {(err || state?.error) && <p className="text-sm text-red-600">{err ?? state?.error}</p>}
      <div className="flex items-center gap-3">
        <Submit busy={busy} />
        {!compact && !img && (
          <label className="cursor-pointer text-sm text-slate-500 hover:text-blue-600">
            {busy ? "上传中…" : "🖼 图片"}
            <input type="file" accept="image/webp,image/jpeg,image/png,image/gif" className="hidden" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        )}
      </div>
    </form>
  );
}
