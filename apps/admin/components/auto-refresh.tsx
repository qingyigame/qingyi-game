"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** 页面可见时每隔几秒刷新一次数据（客服工作台看新消息） */
export function AutoRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      const busy = document.activeElement instanceof HTMLTextAreaElement && document.activeElement.value !== "";
      if (document.visibilityState === "visible" && !busy) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [seconds, router]);
  return null;
}
