"use client";

import { useActionState, useState, useTransition } from "react";
import { BIO_MAX, DEFAULT_AVATAR_COUNT, NICKNAME_MAX, UPLOAD_RULES, defaultAvatarColor } from "@qingyi/shared";
import { compressAvatar } from "@/lib/image-compress";
import { setAvatar, setDefaultAvatar, updateProfile } from "@/lib/auth/actions";
import { Field, Message, Submit } from "./auth-ui";

export function ProfileForm({ nickname, bio, nextChange }: { nickname: string; bio: string; nextChange: string | null }) {
  const [state, action] = useActionState(updateProfile, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      <Field label={`昵称（2–${NICKNAME_MAX} 个字，30 天内只能改一次）`} name="nickname" defaultValue={nickname} maxLength={NICKNAME_MAX} required />
      {nextChange && <p className="-mt-3 mb-4 text-xs text-slate-500">下次可修改昵称：{nextChange}</p>}
      <Field label={`签名（最多 ${BIO_MAX} 字，可不填）`} name="bio" defaultValue={bio} maxLength={BIO_MAX} />
      <Submit>保存</Submit>
    </form>
  );
}

export function AvatarPicker() {
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | undefined>();
  const [pending, start] = useTransition();

  async function upload(file: File | undefined) {
    if (!file) return;
    setMsg({ ok: "处理中…" });
    try {
      const img = await compressAvatar(file);
      if (img.blob.size > UPLOAD_RULES.avatar.maxBytes) throw new Error("图片太大");
      const res = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "avatar", contentType: "image/webp", size: img.blob.size }),
      });
      const sign = (await res.json()) as { error?: string; uploadUrl: string; mediaId: string | null };
      if (!res.ok || !sign.mediaId) throw new Error(sign.error ?? "申请上传失败");
      const put = await fetch(sign.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/webp" }, body: img.blob });
      if (!put.ok) throw new Error(`上传失败（${put.status}）`);
      start(async () => setMsg(await setAvatar(sign.mediaId!)));
    } catch (e) {
      setMsg({ error: e instanceof Error ? e.message : "上传失败" });
    }
  }

  return (
    <div>
      <Message state={msg} />
      <label className="mb-4 inline-block cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm">
        上传自己的图片
        <input type="file" accept="image/webp,image/jpeg,image/png" className="hidden" disabled={pending} onChange={(e) => upload(e.target.files?.[0])} />
      </label>
      <p className="mb-2 text-sm text-slate-700">或选一个默认头像</p>
      <div className="grid grid-cols-10 gap-2">
        {Array.from({ length: DEFAULT_AVATAR_COUNT }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            disabled={pending}
            aria-label={`默认头像 ${n}`}
            onClick={() => start(async () => setMsg(await setDefaultAvatar(n)))}
            className="aspect-square rounded-full"
            style={{ background: defaultAvatarColor(n) }}
          />
        ))}
      </div>
    </div>
  );
}
