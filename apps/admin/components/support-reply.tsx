"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { reply } from "@/lib/support-actions";
import { compressImage } from "@/lib/image-compress";

function Send({ busy }: { busy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending || busy} className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-60">
      {pending ? "…" : "回复"}
    </button>
  );
}

/** 客服回复框：Enter 发送，Shift+Enter 换行；可带 1 张图 */
export function SupportReply({ conversationId }: { conversationId: string }) {
  const [state, action] = useActionState(reply, undefined);
  const [img, setImg] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (state?.sent) {
      const ta = formRef.current?.querySelector("textarea");
      if (ta) ta.value = "";
      setImg(null);
      router.refresh();
    }
  }, [state?.sent, router]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      const { main } = await compressImage(f);
      const blob = main instanceof File ? main : main.blob;
      const fd = new FormData();
      fd.append("file", blob, "image");
      const r = await fetch("/api/support-upload", { method: "POST", body: fd });
      const d = (await r.json()) as { mediaId?: string; error?: string };
      if (!r.ok || !d.mediaId) throw new Error(d.error ?? "上传失败");
      setImg({ id: d.mediaId, url: URL.createObjectURL(blob) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "上传失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} action={action} className="border-t border-slate-200 bg-white p-3">
      <input type="hidden" name="conversation_id" value={conversationId} />
      <input type="hidden" name="media_id" value={img?.id ?? ""} />
      {img && (
        <div className="relative mb-2 inline-block">
          <img src={img.url} alt="" className="h-20 rounded-lg" />
          <button type="button" onClick={() => setImg(null)} className="absolute -right-2 -top-2 h-5 w-5 rounded-full bg-slate-700 text-xs text-white">×</button>
        </div>
      )}
      {(err || state?.error) && <p className="mb-2 text-sm text-red-600">{err ?? state?.error}</p>}
      <div className="flex items-end gap-2">
        <label className="shrink-0 cursor-pointer px-1 py-2 text-xl" title="发图片">
          {busy ? "⏳" : "🖼"}
          <input type="file" accept="image/webp,image/jpeg,image/png,image/gif" className="hidden" disabled={busy}
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <textarea name="body" rows={2} maxLength={1000} placeholder="回复玩家…（Enter 发送，Shift+Enter 换行）"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="max-h-40 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500" />
        <Send busy={busy} />
      </div>
    </form>
  );
}
