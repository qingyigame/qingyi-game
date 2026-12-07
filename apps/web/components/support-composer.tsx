"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { sendSupport } from "@/lib/support-actions";
import { uploadSupportImage } from "@/lib/upload-client";

function Send({ busy }: { busy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending || busy} className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-60">
      {pending ? "…" : "发送"}
    </button>
  );
}

/**
 * 客服输入框：Enter 发送，Shift+Enter 换行；每条最多 1 张图（Q24）。
 * askEmail：游客第一次留言要填联系邮箱；canImage：游客要先有会话才能发图。
 */
export function SupportComposer({ askEmail, canImage }: { askEmail: boolean; canImage: boolean }) {
  const [state, action] = useActionState(sendSupport, undefined);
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
    try { setImg(await uploadSupportImage(f)); } catch (e) { setErr(e instanceof Error ? e.message : "上传失败"); } finally { setBusy(false); }
  }

  return (
    <form ref={formRef} action={action} className="border-t border-slate-200 bg-white p-3">
      <input type="hidden" name="media_id" value={img?.id ?? ""} />
      {askEmail && (
        <label className="mb-2 block text-sm">
          <span className="text-slate-600">联系邮箱（必填，客服回复后可能通过邮件联系你）</span>
          <input name="email" type="email" required maxLength={254} placeholder="you@example.com"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-500" />
        </label>
      )}
      {img && (
        <div className="relative mb-2 inline-block">
          <img src={img.url} alt="" className="h-20 rounded-lg" />
          <button type="button" onClick={() => setImg(null)} className="absolute -right-2 -top-2 h-5 w-5 rounded-full bg-slate-700 text-xs text-white">×</button>
        </div>
      )}
      {(err || state?.error) && <p className="mb-2 text-sm text-red-600">{err ?? state?.error}</p>}
      <div className="flex items-end gap-2">
        {canImage && (
          <label className="shrink-0 cursor-pointer px-1 py-2 text-xl" title="发图片（5 MB 以内）">
            {busy ? "⏳" : "🖼"}
            <input type="file" accept="image/webp,image/jpeg,image/png,image/gif" className="hidden" disabled={busy}
              onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        )}
        <textarea name="body" rows={askEmail ? 3 : 1} maxLength={1000} placeholder="描述你遇到的问题…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
        <Send busy={busy} />
      </div>
    </form>
  );
}
