"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** 游客没有实时连接：页面可见时每 5 秒查一次有没有新回复（Q42） */
export function SupportPoller({ last }: { last: number }) {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/support/poll?after=${last}`, { cache: "no-store" });
        const d = (await r.json()) as { last?: number };
        if (!stopped && d.last && d.last > last) router.refresh();
      } catch { /* 网络抖动，下次再查 */ }
    };
    const id = setInterval(tick, 5000);
    return () => { stopped = true; clearInterval(id); };
  }, [last, router]);
  return null;
}
