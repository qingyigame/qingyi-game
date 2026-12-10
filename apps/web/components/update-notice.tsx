"use client";

import { useEffect, useState } from "react";

/** 网站发布新版本后，在页面底部提示玩家刷新（不自动刷新，免得冲掉正在写的内容） */
export function UpdateNotice() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { v } = (await r.json()) as { v?: string };
        if (v && v !== __BUILD_ID__) setStale(true);
      } catch { /* 网络不好时下次再查 */ }
    };
    const id = setInterval(check, 5 * 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, []);
  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
      <div className="flex items-center gap-3 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
        网站已更新，点击刷新获得最新版
        <button type="button" onClick={() => location.reload()} className="rounded-full bg-blue-500 px-3 py-1 font-medium hover:bg-blue-400">刷新</button>
      </div>
    </div>
  );
}
