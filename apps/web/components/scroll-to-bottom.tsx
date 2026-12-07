"use client";

import { useEffect } from "react";

/** 有新消息时滚到最底部 */
export function ScrollToBottom({ last }: { last: number }) {
  useEffect(() => {
    const el = document.getElementById("chat-scroll");
    if (el) el.scrollTop = el.scrollHeight;
  }, [last]);
  return null;
}
