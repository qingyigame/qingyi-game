"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

/**
 * 订阅自己的私有频道 user:<id>（第 8 节：每人只开 1 个连接）。
 * 收到新消息 / 通知就刷新页面数据；切回窗口时也刷新一次。
 */
export function RealtimeRefresh({ userId, url, anonKey, events }: { userId: string; url: string; anonKey: string; events: string[] }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createBrowserClient(url, anonKey);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 150);
    };
    let channel: ReturnType<typeof supabase.channel> | undefined;
    (async () => {
      await supabase.realtime.setAuth();
      channel = supabase.channel(`user:${userId}`, { config: { private: true } });
      for (const e of events) channel.on("broadcast", { event: e }, refresh);
      channel.subscribe();
    })();
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [userId, url, anonKey, events.join(","), router]);
  return null;
}
