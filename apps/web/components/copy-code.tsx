"use client";

import { useRef, useState } from "react";

/** 兑换码 + 复制按钮。浏览器不让写剪贴板时（如部分 App 内置浏览器），选中码的文字让玩家长按复制 */
export function CopyCode({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "done" | "manual">("idle");
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <div className="flex items-center gap-3">
      <span ref={ref} className="min-w-0 flex-1 select-all break-all font-mono text-base font-semibold text-slate-900">{code}</span>
      {state === "manual" && <span className="shrink-0 text-xs text-amber-600">请长按复制</span>}
      <button type="button"
        className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${state === "done" ? "bg-green-50 text-green-700" : "bg-blue-600 text-white hover:bg-blue-700"}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setState("done");
            setTimeout(() => setState("idle"), 2000);
          } catch {
            if (ref.current) getSelection()?.selectAllChildren(ref.current);
            setState("manual");
          }
        }}>
        {state === "done" ? "已复制 ✓" : "复制"}
      </button>
    </div>
  );
}
