"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { REPORT_DETAIL_MAX, REPORT_REASONS } from "@qingyi/shared";
import { submitReport } from "@/lib/forum-actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="rounded-lg bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60">
      {pending ? "提交中…" : "提交举报"}
    </button>
  );
}

export function ReportForm({ type, id }: { type: string; id: string }) {
  const [state, action] = useActionState(submitReport, undefined);
  if (state?.ok) return <p className="rounded-lg bg-green-50 px-3 py-3 text-sm text-green-700">{state.ok}</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="target_type" value={type} />
      <input type="hidden" name="target_id" value={id} />
      <div className="grid grid-cols-2 gap-2">
        {REPORT_REASONS.map((r) => (
          <label key={r.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm has-[:checked]:border-red-400 has-[:checked]:bg-red-50">
            <input type="radio" name="reason" value={r.key} required /> {r.label}
          </label>
        ))}
      </div>
      <textarea name="detail" maxLength={REPORT_DETAIL_MAX} rows={3} placeholder="补充说明（可不写）"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <Submit />
    </form>
  );
}
