"use client";

import { useState } from "react";

/** 分享：复制当前页面链接（Q19：分享不计数） */
export function CopyLink() {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="text-sm text-slate-500 hover:text-blue-600"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.href.split("#")[0]);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          prompt("复制这个链接", location.href);
        }
      }}>
      {done ? "已复制链接" : "🔗 分享"}
    </button>
  );
}
