"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { REVIEW_CONTENT_MAX, ratingLabel } from "@qingyi/shared";
import { submitReview } from "@/lib/game-actions";

function Submit({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
      {pending ? "请稍候…" : editing ? "修改评价" : "发表评价"}
    </button>
  );
}

/** 打分（0–10 整数）+ 可选文字 */
export function ReviewForm({ gameId, slug, mine }: { gameId: number; slug: string; mine: { rating: number; content: string } | null }) {
  const [state, action] = useActionState(submitReview, undefined);
  const [rating, setRating] = useState<number | null>(mine?.rating ?? null);
  return (
    <form action={action} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <input type="hidden" name="game_id" value={gameId} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="rating" value={rating ?? ""} />
      <div className="mb-2 text-sm text-slate-600">{mine ? "我的评价" : "给这款游戏打分"}</div>
      <div className="mb-3 flex flex-wrap items-center gap-1">
        {Array.from({ length: 11 }, (_, n) => (
          <button key={n} type="button" onClick={() => setRating(n)}
            className={`h-9 w-9 rounded-lg text-sm font-medium ${rating === n ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-700 hover:bg-amber-100"}`}>
            {n}
          </button>
        ))}
        {rating !== null && <span className="ml-2 text-sm text-amber-600">{ratingLabel(rating)}</span>}
      </div>
      <textarea name="content" defaultValue={mine?.content ?? ""} maxLength={REVIEW_CONTENT_MAX} rows={3}
        placeholder="说说你的看法（可不写）"
        className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
      {state?.error && <p className="mb-2 text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p className="mb-2 text-sm text-green-700">{state.ok}</p>}
      <div className="flex items-center gap-3">
        <Submit editing={!!mine} />
        {rating === null && <span className="text-sm text-slate-400">先选分数</span>}
      </div>
    </form>
  );
}
