import { relativeTime } from "@qingyi/shared";
import { briefAvatar, type ChatMessage } from "@/lib/chat";
import { messageAction } from "@/lib/chat-actions";
import { Avatar } from "./avatar";
import { ScrollToBottom } from "./scroll-to-bottom";

function Act({ kind, id, mid, op, label }: { kind: string; id: number; mid: number; op: string; label: string }) {
  return (
    <form action={messageAction} className="inline">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="message_id" value={mid} />
      <input type="hidden" name="op" value={op} />
      <button className="text-[11px] text-slate-400 hover:text-red-600">{label}</button>
    </form>
  );
}

const ROLE: Record<string, string> = { owner: "群主", admin: "管理员" };

/** 聊天记录：自己的靠右，别人的靠左；系统提示居中 */
export function ChatView({ kind, id, messages, olderHref }: { kind: "dm" | "group"; id: number; messages: ChatMessage[]; olderHref: string | null }) {
  return (
    <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4" id="chat-scroll">
      {olderHref && <div className="text-center"><a href={olderHref} className="text-xs text-blue-600">查看更早的消息</a></div>}
      {messages.map((m) => {
        if (m.kind === "system") {
          return <p key={m.id} className="text-center text-xs text-slate-400">{m.body} · {relativeTime(m.created_at)}</p>;
        }
        const gone = m.recalled || m.deleted;
        return (
          <div key={m.id} id={`m${m.id}`} className={`flex gap-2 ${m.is_mine ? "flex-row-reverse" : ""}`}>
            <a href={m.sender ? `/u/${m.sender.player_code}` : "#"} className="shrink-0">
              <Avatar url={briefAvatar(m.sender)} n={m.sender?.default_avatar ?? 1} size={34} />
            </a>
            <div className={`max-w-[75%] ${m.is_mine ? "items-end text-right" : ""} flex flex-col`}>
              {kind === "group" && !m.is_mine && (
                <span className="mb-0.5 text-xs text-slate-500">
                  {m.sender?.nickname}{m.sender_role && ROLE[m.sender_role] && <span className="ml-1 rounded bg-amber-50 px-1 text-amber-600">{ROLE[m.sender_role]}</span>}
                </span>
              )}
              {gone ? (
                <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-400">
                  {m.recalled ? `${m.is_mine ? "你" : m.sender?.nickname ?? "对方"}撤回了一条消息` : "该消息已被群管理删除"}
                </span>
              ) : m.media_id ? (
                <a href={`/api/chat-media/${m.media_id}`} target="_blank" rel="noreferrer">
                  <img src={`/api/chat-media/${m.media_id}`} alt="" loading="lazy" className="max-h-60 rounded-lg" />
                </a>
              ) : (
                <span className={`inline-block whitespace-pre-line break-words rounded-2xl px-3 py-2 text-left text-sm ${m.is_mine ? "bg-blue-600 text-white" : "bg-white text-slate-800 ring-1 ring-slate-200"}`}>
                  {m.body}
                </span>
              )}
              <span className="mt-0.5 flex gap-2 text-[11px] text-slate-400">
                {relativeTime(m.created_at)}
                {!gone && m.can_recall && <Act kind={kind} id={id} mid={m.id} op="recall" label="撤回" />}
                {!gone && m.can_delete && <Act kind={kind} id={id} mid={m.id} op="delete" label="删除（管理）" />}
                {!m.can_recall && <Act kind={kind} id={id} mid={m.id} op="hide" label="删除" />}
              </span>
            </div>
          </div>
        );
      })}
      {!messages.length && <p className="py-10 text-center text-sm text-slate-400">还没有消息，打个招呼吧</p>}
      <ScrollToBottom last={messages[messages.length - 1]?.id ?? 0} />
    </div>
  );
}
