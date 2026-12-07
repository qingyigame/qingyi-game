"use client";

import { useEffect, useState } from "react";
import { heartbeat } from "@/lib/support-actions";

type Status = "online" | "away" | "offline";
const LABEL: Record<Status, string> = { online: "● 客服在线", away: "◐ 暂时离开", offline: "○ 客服离线" };
const COLOR: Record<Status, string> = { online: "text-emerald-600", away: "text-amber-600", offline: "text-slate-400" };

/**
 * 客服在线状态（放在后台顶部，每个页面都在）：选「在线」后每 30 秒发一次心跳；
 * 关掉后台超过 2 分钟没心跳，系统自动当作离线，新留言转工单。
 */
export function SupportPresence() {
  const [status, setStatus] = useState<Status>("offline");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("qy_agent_status");
    if (saved === "online" || saved === "away") setStatus(saved);
  }, []);

  useEffect(() => {
    let alive = true;
    const beat = async () => {
      const r = await heartbeat(status).catch(() => ({ error: "网络错误" }));
      if (alive) setErr("error" in r ? r.error : null);
    };
    beat();
    if (status === "offline") return () => { alive = false; };
    const id = setInterval(beat, 30_000);
    return () => { alive = false; clearInterval(id); };
  }, [status]);

  return (
    <label className={`flex items-center gap-1 text-sm ${COLOR[status]}`} title={err ?? "客服在线时，玩家留言直接进会话；离线时自动转工单"}>
      <select value={status} onChange={(e) => {
        const s = e.target.value as Status;
        localStorage.setItem("qy_agent_status", s);
        setStatus(s);
      }} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm">
        {(Object.keys(LABEL) as Status[]).map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
      </select>
      {err && <span className="text-xs text-red-600">!</span>}
    </label>
  );
}
