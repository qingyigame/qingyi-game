import { averageRating } from "@qingyi/shared";
import type { GameCard } from "@/lib/games";

export function Score({ sum, count, className = "" }: { sum: number; count: number; className?: string }) {
  const avg = averageRating(sum, count);
  return avg === null
    ? <span className={`text-slate-400 ${className}`}>暂无评分</span>
    : <span className={`font-semibold text-amber-500 ${className}`}>{avg.toFixed(1)}</span>;
}

/** 游戏卡片：封面、名称、简介、评分、标签；整卡可点 */
export function GameCardView({ g }: { g: GameCard }) {
  return (
    <a href={`/games/${g.slug}`} className="group block overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:shadow-md">
      <div className="aspect-video bg-slate-100">
        {g.cover && <img src={g.cover} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </div>
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 font-semibold text-slate-900 group-hover:text-blue-600">{g.name}</h3>
          <Score sum={g.rating_sum} count={g.rating_count} className="shrink-0 text-sm" />
        </div>
        <p className="mt-1 line-clamp-2 min-h-10 text-sm text-slate-500">{g.summary}</p>
        {g.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {g.tags.map((t) => <span key={t} className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{t}</span>)}
          </div>
        )}
      </div>
    </a>
  );
}

export function GameGrid({ games, empty }: { games: GameCard[]; empty: string }) {
  if (!games.length) return <p className="rounded-2xl bg-white py-16 text-center text-slate-400 ring-1 ring-slate-200">{empty}</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
      {games.map((g) => <GameCardView key={g.id} g={g} />)}
    </div>
  );
}
