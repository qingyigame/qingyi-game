"use client";

import { useEffect, useRef, useState } from "react";

type Suggestion = { slug: string; name: string; icon: string | null };

/** 游戏名称搜索：输入时防抖显示建议（图标 + 名称），回车进入搜索结果页 */
export function SearchBox({ initial = "" }: { initial?: string }) {
  const [q, setQ] = useState(initial);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (!term) { setItems([]); return; }
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/games/suggest?q=${encodeURIComponent(term)}`);
        const json = (await res.json()) as { items?: Suggestion[] };
        if (id === seq.current) setItems(json.items ?? []);
      } catch { /* 忽略，回车仍可搜索 */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <form action="/search" className="relative w-full" onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}>
      <input
        name="q"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxLength={30}
        placeholder="搜索游戏名"
        autoComplete="off"
        className="w-full rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
      />
      {open && items.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
          {items.map((s) => (
            <li key={s.slug}>
              <a href={`/games/${s.slug}`} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50">
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  {s.icon && <img src={s.icon} alt="" className="h-full w-full object-cover" />}
                </span>
                <span className="text-sm text-slate-800">{s.name}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
