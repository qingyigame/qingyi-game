"use client";

import { useEffect, useRef, useState } from "react";

export type Notice = { id: number; title: string; text: string; date: string };

/**
 * 游戏专属页的公告：轮播文字 + 「公告」按钮 + 右侧抽屉。
 * 返回的是几个并列元素，由父级 flex 用 order 排位置（电脑一行，手机轮播换到第二行）。
 */
export function GameNotices({ notices }: { notices: Notice[] }) {
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState(0);
  const [detail, setDetail] = useState(false); // 手机：是否在看正文
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (notices.length < 2) return;
    const t = setInterval(() => setTick((i) => (i + 1) % notices.length), 4000);
    return () => clearInterval(t);
  }, [notices.length]);

  if (!notices.length) return null;

  // showModal 自带：Esc 关闭、焦点移进抽屉、关闭后焦点回到原来的按钮
  const open = (i: number, toDetail: boolean) => {
    setSel(i);
    setDetail(toDetail);
    ref.current?.showModal();
  };
  const cur = notices[sel];

  return (
    <>
      <button type="button" onClick={() => open(tick, true)}
        className="order-3 flex w-full min-w-0 items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-left text-sm md:order-2 md:w-auto md:flex-1">
        <span className="shrink-0 font-bold text-amber-400">公告</span>
        <span className="min-w-0 flex-1 truncate">{notices[tick].title}</span>
        {notices.length > 1 && <span className="shrink-0 text-xs opacity-60">{tick + 1} / {notices.length}</span>}
      </button>

      <button type="button" onClick={() => open(0, false)}
        className="relative order-2 ml-auto shrink-0 rounded-full border border-white/30 bg-black/45 px-3 py-1.5 text-sm font-semibold md:order-3 md:ml-0">
        ☰ 公告
        <span className="absolute -right-1.5 -top-1.5 rounded-full bg-red-500 px-1.5 text-[10px] leading-4">{notices.length}</span>
      </button>

      <dialog ref={ref} aria-label="全部公告"
        onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
        className="m-0 ml-auto h-dvh max-h-none w-[85vw] max-w-none bg-gray-900 p-0 text-white shadow-2xl backdrop:bg-black/50 md:w-[60vw]">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            {detail ? (
              <button type="button" onClick={() => setDetail(false)} className="text-sm md:hidden">‹ 返回</button>
            ) : null}
            <span className={`font-bold ${detail ? "max-md:hidden" : ""}`}>全部公告</span>
            <button type="button" onClick={() => ref.current?.close()} aria-label="关闭" className="px-2 text-lg leading-none">✕</button>
          </div>
          <div className="flex min-h-0 flex-1">
            <ul className={`overflow-y-auto border-white/10 md:block md:w-2/5 md:border-r ${detail ? "max-md:hidden" : "w-full"}`}>
              {notices.map((n, i) => (
                <li key={n.id}>
                  <button type="button" onClick={() => { setSel(i); setDetail(true); }}
                    className={`block w-full border-b border-white/5 px-4 py-3 text-left text-sm ${i === sel ? "md:border-l-4 md:border-l-amber-500 md:bg-amber-500/10" : ""}`}>
                    {n.title}
                    <div className="mt-0.5 text-xs opacity-50">{n.date}</div>
                  </button>
                </li>
              ))}
            </ul>
            <article className={`min-w-0 flex-1 overflow-y-auto p-4 ${detail ? "" : "max-md:hidden"}`}>
              <h2 className="font-bold">{cur.title}</h2>
              <div className="mt-1 text-xs opacity-50">{cur.date}</div>
              <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed opacity-90">{cur.text}</p>
            </article>
          </div>
        </div>
      </dialog>
    </>
  );
}
