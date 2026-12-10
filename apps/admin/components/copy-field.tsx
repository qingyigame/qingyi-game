"use client";

import { useState } from "react";

/** 一个可复制的值；secret 时默认显示成圆点，点「显示」才看得到 */
export function CopyField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret);
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1 text-sm ring-1 ring-slate-200">
      <span className="text-slate-500">{label}</span>
      <span className="font-mono">{shown ? value : "••••••"}</span>
      {secret && (
        <button type="button" onClick={() => setShown(!shown)} className="text-xs text-slate-500 underline">{shown ? "隐藏" : "显示"}</button>
      )}
      <button type="button" onClick={copy} className="rounded bg-slate-900 px-2 py-0.5 text-xs text-white hover:bg-slate-700">
        {copied ? "已复制" : "复制"}
      </button>
    </span>
  );
}
