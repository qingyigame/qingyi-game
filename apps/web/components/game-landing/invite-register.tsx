"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import type { ClickEvent } from "@qingyi/shared";

/** 注册必须填邀请码的游戏：点「注册」先弹窗提醒，一键复制邀请码后再去注册 */
export function InviteRegisterButton({ href, code, gameId, device, className }: {
  href: string;
  code: string;
  gameId: number;
  device: ClickEvent["device"];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { /* 复制不了就让玩家手动记 */ }
  };
  const go = () => {
    void copy();
    const body: ClickEvent = { game_id: gameId, button: "register", device };
    navigator.sendBeacon?.("/api/games/click", new Blob([JSON.stringify(body)], { type: "application/json" }));
    setOpen(false);
  };
  return (
    <>
      <button type="button" onClick={() => { setCopied(false); setOpen(true); }} className={className}>注册</button>
      {/* 挂到 body 上：底部按钮栏有毛玻璃效果，弹窗放在里面会被困在栏里 */}
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-xl">
            <h2 id="invite-title" className="text-lg font-semibold">注册时请填写邀请码</h2>
            <p className="mt-1 text-sm text-slate-500">这款游戏注册必须填写邀请码，否则无法注册</p>
            <div className="my-4 rounded-xl bg-blue-50 py-3 font-mono text-2xl font-bold tracking-widest text-blue-700">{code}</div>
            <div className="flex gap-2">
              <button type="button" onClick={copy}
                className="flex-1 rounded-lg border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                {copied ? "已复制 ✓" : "复制邀请码"}
              </button>
              <a href={href} target="_blank" rel="noopener noreferrer" onClick={go}
                className="flex-1 rounded-lg bg-blue-600 py-2 text-sm font-medium text-white hover:bg-blue-700">复制并去注册</a>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="mt-3 text-xs text-slate-400 hover:text-slate-600">关闭</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
