import { createClient, requireAdmin } from "@/lib/supabase";
import { formatBeijing } from "@/lib/time";
import { closeConversation, openTicket, setTicketStatus } from "@/lib/support-actions";
import { TICKET_STATUS_COLOR, TICKET_STATUS_LABEL, who, type Brief, type TicketStatus } from "@/lib/support";
import { Notice, Shell } from "@/components/shell";
import { AutoRefresh } from "@/components/auto-refresh";
import { SupportReply } from "@/components/support-reply";

export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "unread", label: "未读" },
  { key: "open", label: "进行中" },
  { key: "closed", label: "已结束" },
  { key: "all", label: "全部" },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = {
  id: string; status: string; user_brief: Brief; guest_email: string | null; last_message_at: string;
  preview: string | null; unread: number; ticket_id: number | null; ticket_status: TicketStatus | null;
};
type Msg = { id: number; sender_type: string; body: string; media_id: string | null; created_at: string };
type Detail = {
  id: string; status: string; created_at: string; guest_email: string | null; agent_online: boolean;
  user: Brief; user_email: string | null; messages: Msg[];
  tickets: { id: number; status: TicketStatus; subject: string; created_at: string }[];
};
type Ev = { id: number; from_status: string | null; to_status: string; actor_type: string; note: string | null; created_at: string };

const ACTOR: Record<string, string> = { user: "玩家", guest: "游客", agent: "客服", system: "系统" };

export default async function SupportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const f = FILTERS.find((x) => x.key === sp.f)?.key ?? "open";
  const cid = sp.c && UUID.test(sp.c) ? sp.c : null;
  const supabase = await createClient();
  if (cid) await supabase.rpc("admin_support_mark_read", { p_conversation_id: cid });
  const [{ data: rows, error }, { data: detail }] = await Promise.all([
    supabase.rpc("admin_support_conversations", { p_filter: f }),
    cid ? supabase.rpc("admin_support_get", { p_conversation_id: cid }) : Promise.resolve({ data: null }),
  ]);
  const d = detail as Detail | null;
  const active = d?.tickets.find((t) => t.status !== "closed") ?? null;
  const { data: events } = active ? await supabase.rpc("admin_ticket_events", { p_ticket_id: active.id }) : { data: null };

  return (
    <Shell me={me} active="/support">
      <AutoRefresh seconds={8} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <h1 className="text-2xl font-semibold">客服工作台</h1>
        <p className="text-sm text-slate-500">右上角选「在线」后，玩家留言直接进会话；离线时自动转工单。页面每 8 秒自动刷新。</p>
      </div>
      <Notice ok={sp.ok} error={sp.error ?? error?.message} />
      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <aside className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="flex gap-1 border-b border-slate-100 p-2">
            {FILTERS.map((x) => (
              <a key={x.key} href={`/support?f=${x.key}${cid ? `&c=${cid}` : ""}`}
                className={`rounded-lg px-2.5 py-1 text-sm ${x.key === f ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{x.label}</a>
            ))}
          </div>
          <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
            {((rows as Row[] | null) ?? []).map((r) => (
              <li key={r.id}>
                <a href={`/support?f=${f}&c=${r.id}`} className={`block px-3 py-2.5 text-sm hover:bg-slate-50 ${r.id === cid ? "bg-slate-100" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span className="flex-1 truncate font-medium">{who(r.user_brief, r.guest_email)}</span>
                    {r.unread > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[11px] text-white">{r.unread}</span>}
                  </div>
                  <div className="truncate text-slate-500">{r.preview ?? "（无内容）"}</div>
                  <div className="mt-0.5 flex gap-2 text-xs text-slate-400">
                    <span>{formatBeijing(r.last_message_at)}</span>
                    {r.status === "closed" && <span>已结束</span>}
                    {r.ticket_status && <span className={`rounded px-1 ${TICKET_STATUS_COLOR[r.ticket_status]}`}>工单{TICKET_STATUS_LABEL[r.ticket_status]}</span>}
                  </div>
                </a>
              </li>
            ))}
            {!(rows as Row[] | null)?.length && <li className="px-3 py-10 text-center text-sm text-slate-400">没有会话</li>}
          </ul>
        </aside>

        {d ? (
          <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm">
              <span className="font-medium">{who(d.user, d.guest_email)}</span>
              <span className="text-slate-500">{d.user ? d.user_email : "游客（未登录）"}</span>
              <span className="text-slate-400">开始于 {formatBeijing(d.created_at)}</span>
              {d.status === "closed" && <span className="rounded bg-slate-100 px-1.5 text-slate-500">已结束</span>}
              {d.status === "open" && (
                <form action={closeConversation} className="ml-auto">
                  <input type="hidden" name="conversation_id" value={d.id} />
                  <button className="text-slate-500 hover:text-red-600">结束会话</button>
                </form>
              )}
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
              {d.messages.map((m) => m.sender_type === "system" ? (
                <p key={m.id} className="text-center text-xs text-slate-400">{m.body} · {formatBeijing(m.created_at)}</p>
              ) : (
                <div key={m.id} className={`flex ${m.sender_type === "agent" ? "justify-end" : ""}`}>
                  <div className={`flex max-w-[75%] flex-col ${m.sender_type === "agent" ? "items-end" : ""}`}>
                    {m.media_id && (
                      <a href={`/api/support-media/${m.media_id}`} target="_blank" rel="noreferrer" className="mb-1">
                        <img src={`/api/support-media/${m.media_id}`} alt="" loading="lazy" className="max-h-60 rounded-lg" />
                      </a>
                    )}
                    {m.body && (
                      <span className={`whitespace-pre-line break-words rounded-2xl px-3 py-2 text-sm ${m.sender_type === "agent" ? "bg-slate-900 text-white" : "bg-white ring-1 ring-slate-200"}`}>{m.body}</span>
                    )}
                    <span className="mt-0.5 text-[11px] text-slate-400">{ACTOR[m.sender_type]} · {formatBeijing(m.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
            <SupportReply conversationId={d.id} />
            <div className="border-t border-slate-100 p-4 text-sm">
              {active ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">工单 {active.id}</span>
                    <span className={`rounded px-1.5 ${TICKET_STATUS_COLOR[active.status]}`}>{TICKET_STATUS_LABEL[active.status]}</span>
                    <span className="truncate text-slate-500">{active.subject}</span>
                  </div>
                  <form action={setTicketStatus} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="conversation_id" value={d.id} />
                    <input type="hidden" name="ticket_id" value={active.id} />
                    <select name="status" defaultValue={active.status} className="rounded-lg border border-slate-300 px-2 py-1">
                      {(Object.keys(TICKET_STATUS_LABEL) as TicketStatus[]).map((s) => <option key={s} value={s}>{TICKET_STATUS_LABEL[s]}</option>)}
                    </select>
                    <input name="note" maxLength={500} placeholder="备注（只有后台能看到）" className="min-w-48 flex-1 rounded-lg border border-slate-300 px-2 py-1" />
                    <button className="rounded-lg bg-slate-900 px-3 py-1 text-white">保存</button>
                  </form>
                  <p className="text-xs text-slate-400">标为「已解决」后，玩家 7 天内回复会自动重开，7 天没回复自动关闭。</p>
                  <ol className="space-y-1 text-xs text-slate-500">
                    {((events as Ev[] | null) ?? []).map((e) => (
                      <li key={e.id}>
                        {formatBeijing(e.created_at)} · {ACTOR[e.actor_type]}：
                        {e.from_status ? `${TICKET_STATUS_LABEL[e.from_status as TicketStatus]} → ` : "新建 → "}
                        {TICKET_STATUS_LABEL[e.to_status as TicketStatus]}{e.note && `（${e.note}）`}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <form action={openTicket} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="conversation_id" value={d.id} />
                  <span className="text-slate-500">这个会话没有进行中的工单。</span>
                  <input name="subject" maxLength={60} placeholder="工单标题（可空，默认取第一条留言）" className="min-w-48 flex-1 rounded-lg border border-slate-300 px-2 py-1" />
                  <button className="rounded-lg border border-slate-300 px-3 py-1 hover:bg-slate-50">转为工单</button>
                </form>
              )}
              {d.tickets.length > (active ? 1 : 0) && (
                <p className="mt-3 text-xs text-slate-400">
                  历史工单：{d.tickets.filter((t) => t.id !== active?.id).map((t) => `${t.id}（${TICKET_STATUS_LABEL[t.status]}）`).join("、")}
                </p>
              )}
            </div>
          </section>
        ) : (
          <section className="flex min-h-[50vh] items-center justify-center rounded-2xl bg-white text-sm text-slate-400 shadow-sm ring-1 ring-slate-200">
            {cid ? "会话不存在（游客会话可能已过期删除）" : "从左边选一个会话"}
          </section>
        )}
      </div>
    </Shell>
  );
}
