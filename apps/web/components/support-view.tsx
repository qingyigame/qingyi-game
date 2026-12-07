import { relativeTime } from "@qingyi/shared";
import type { SupportMessage } from "@/lib/support";
import { ScrollToBottom } from "./scroll-to-bottom";

/** 客服聊天记录：自己的靠右，客服靠左，系统提示居中 */
export function SupportView({ messages, empty }: { messages: SupportMessage[]; empty: string }) {
  return (
    <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4" id="chat-scroll">
      {messages.map((m) => {
        if (m.sender_type === "system") {
          return <p key={m.id} className="mx-auto max-w-md text-center text-xs text-slate-400">{m.body} · {relativeTime(m.created_at)}</p>;
        }
        const mine = m.sender_type !== "agent";
        return (
          <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
            {!mine && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm">🎧</span>}
            <div className={`flex max-w-[75%] flex-col ${mine ? "items-end" : ""}`}>
              {!mine && <span className="mb-0.5 text-xs text-slate-500">{m.agent_name ?? "客服"}</span>}
              {m.media_id && (
                <a href={`/api/support-media/${m.media_id}`} target="_blank" rel="noreferrer" className="mb-1">
                  <img src={`/api/support-media/${m.media_id}`} alt="" loading="lazy" className="max-h-60 rounded-lg" />
                </a>
              )}
              {m.body && (
                <span className={`inline-block whitespace-pre-line break-words rounded-2xl px-3 py-2 text-left text-sm ${mine ? "bg-blue-600 text-white" : "bg-white text-slate-800 ring-1 ring-slate-200"}`}>
                  {m.body}
                </span>
              )}
              <span className="mt-0.5 text-[11px] text-slate-400">{relativeTime(m.created_at)}</span>
            </div>
          </div>
        );
      })}
      {!messages.length && <p className="py-10 text-center text-sm text-slate-400">{empty}</p>}
      <ScrollToBottom last={messages[messages.length - 1]?.id ?? 0} />
    </div>
  );
}
