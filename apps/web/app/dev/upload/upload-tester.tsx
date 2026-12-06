"use client";

import { useState } from "react";
import { UPLOAD_RULES, type UploadPurpose } from "@qingyi/shared";
import { compressImage } from "@/lib/image-compress";

type Result = { key: string; publicUrl: string | null; before: number; after: number; ms: number };

export default function UploadTester() {
  const [purpose, setPurpose] = useState<UploadPurpose>("post");
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setResult(null);
    const t0 = performance.now();
    try {
      setStatus("压缩中…");
      const { main } = await compressImage(file);
      const blob = main instanceof File ? main : main.blob;
      const contentType = main instanceof File ? file.type : "image/webp";

      setStatus("申请上传链接…");
      const signRes = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose, contentType, size: blob.size }),
      });
      const sign = (await signRes.json()) as { error?: string; key: string; uploadUrl: string; publicUrl: string | null };
      if (!signRes.ok) throw new Error(sign.error ?? `申请失败（${signRes.status}）`);

      setStatus("上传中…");
      const put = await fetch(sign.uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: blob });
      if (!put.ok) throw new Error(`上传失败（${put.status}）`);

      setResult({ key: sign.key, publicUrl: sign.publicUrl, before: file.size, after: blob.size, ms: Math.round(performance.now() - t0) });
      setStatus("完成");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  }

  const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;

  return (
    <div className="mt-6 flex flex-col gap-4">
      <label className="flex items-center gap-2 text-sm">
        用途
        <select className="rounded border px-2 py-1" value={purpose} onChange={(e) => setPurpose(e.target.value as UploadPurpose)}>
          {Object.keys(UPLOAD_RULES).map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </label>
      <input type="file" accept="image/webp,image/jpeg,image/png,image/gif" onChange={(e) => onFile(e.target.files?.[0])} />
      {status && <p className="text-sm text-slate-700">{status}</p>}
      {result && (
        <div className="rounded border bg-white p-4 text-sm">
          <p>原图 {kb(result.before)} → 压缩后 {kb(result.after)}，用时 {result.ms} 毫秒</p>
          <p className="mt-1 break-all text-slate-500">{result.key}</p>
          {result.publicUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="mt-3 max-h-64 rounded" src={result.publicUrl} alt="上传结果" />
          )}
        </div>
      )}
    </div>
  );
}
