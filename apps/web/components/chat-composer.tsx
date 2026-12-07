"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { sendMessage } from "@/lib/chat-actions";
import { uploadChatImage } from "@/lib/upload-client";

function Send({ busy }: { busy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending || busy} className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-60">
      {pending ? "…" : "发送"}
    </button>
  );
}

/** 聊天输入框：Enter 发送，Shift+Enter 换行；可带 1 张图 */
export function ChatComposer({ kind, id, disabled }: { kind: "dm" | "group"; id: number; disabled?: string }) {
  const [state, action] = useActionState(sendMessage, undefined);
  const [img, setImg] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (state?.sent) {
      formRef.current?.reset();
      setImg(null);
      router.refresh();
    }
  }, [state?.sent, router]);

  if (disabled) return <p className="border-t border-slate-200 bg-slate-50 py-3 text-center text-sm text-slate-400">{disabled}</p>;

  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try { setImg(await uploadChatImage(f)); } catch (e) { setErr(e instanceof Error ? e.message : "上传失败"); } finally { setBusy(false); }
  }

  return (
    <form ref={formRef} action={action} className="border-t border-slate-200 bg-white p-3">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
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
        <textarea name="body" rows={1} maxLength={1000} placeholder="说点什么…"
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
