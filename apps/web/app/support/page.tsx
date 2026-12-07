import { relativeTime } from "@qingyi/shared";
import { SiteShell } from "@/components/site-shell";
import { Realtime } from "@/components/realtime";
import { SupportView } from "@/components/support-view";
import { SupportComposer } from "@/components/support-composer";
import { SupportPoller } from "@/components/support-poller";
import { createClient } from "@/lib/supabase/server";
import {
  readGuestToken, supportMode, TICKET_STATUS_LABEL,
  type SupportHistory, type SupportState,
} from "@/lib/support";
import { claimGuestSupport, closeSupport, forgetGuestSupport } from "@/lib/support-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "联系客服 - 青衣游戏" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ c?: string; error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { mode, banned, loggedIn } = await supportMode();
  const guestToken = await readGuestToken();

  let state: SupportState;
  let history: SupportHistory[] = [];
  let viewingOld = false;
  if (mode === "user") {
    const viewId = sp.c && UUID.test(sp.c) ? sp.c : null;
    const [{ data: cur }, { data: list }] = await Promise.all([
      viewId ? supabase.rpc("support_get", { p_conversation_id: viewId }) : supabase.rpc("support_current"),
      supabase.rpc("support_my_conversations"),
    ]);
    state = (cur as SupportState | null) ?? { id: null, agent_online: false };
    history = (list as SupportHistory[] | null) ?? [];
    if (!viewId && state.id) {
      const { data: full } = await supabase.rpc("support_get", { p_conversation_id: state.id });
      state = (full as SupportState | null) ?? state;
    }
    viewingOld = Boolean(viewId && state.status === "closed");
    if (state.id) await supabase.rpc("support_mark_read", { p_conversation_id: state.id });
  } else {
    const { data } = guestToken ? await supabase.rpc("guest_support_state", { p_token: guestToken }) : { data: null };
    state = (data as SupportState | null) ?? { id: null, agent_online: false };
  }
  const messages = state.messages ?? [];
  const open = state.status === "open";
  const last = messages[messages.length - 1]?.id ?? 0;
  const ticket = state.ticket && state.ticket.status !== "closed" ? state.ticket : null;
  // 游客：第一次（或上次会话已结束）要填邮箱
  const askEmail = mode === "guest" && !open;

  return (
    <SiteShell active="/support">
      {mode === "user" ? <Realtime events={["support"]} /> : <SupportPoller last={last} />}
      <div className="mx-auto max-w-2xl space-y-3">
        {loggedIn && mode === "user" && guestToken && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
            <span className="flex-1">你在登录前以游客身份联系过客服，要把那段记录并入账号吗？</span>
            <form action={claimGuestSupport}><button className="rounded-lg bg-amber-600 px-3 py-1 text-white">并入账号</button></form>
            <form action={forgetGuestSupport}><button className="text-amber-700 underline">不用了</button></form>
          </div>
        )}
        {banned && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
            你的账号正在封禁中，可以在这里以游客身份留言申诉（需要留联系邮箱）。
          </p>
        )}
        {sp.error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{sp.error}</p>}

        <div className="flex h-[calc(100dvh-14rem)] min-h-[26rem] flex-col overflow-hidden rounded-2xl ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
            {viewingOld && <a href="/support" className="text-slate-400">←</a>}
            <span className="font-medium">{viewingOld ? "历史会话" : "联系客服"}</span>
            {!viewingOld && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${state.agent_online ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                {state.agent_online ? "● 客服在线" : "客服不在线，留言会转成工单"}
              </span>
            )}
            {ticket && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">
                工单 {ticket.id} · {TICKET_STATUS_LABEL[ticket.status]}
              </span>
            )}
            {mode === "user" && open && !viewingOld && (
              <form action={closeSupport} className="ml-auto">
                <button className="text-xs text-slate-500 hover:text-red-600">结束会话</button>
              </form>
            )}
          </div>
          <SupportView
            messages={messages}
            empty={viewingOld ? "没有消息" : "有任何问题都可以在这里留言。客服在线时会实时回复；不在线时留言会转成工单，我们会尽快处理。"}
          />
          {viewingOld ? (
            <p className="border-t border-slate-200 bg-slate-50 py-3 text-center text-sm text-slate-400">这个会话已结束，<a href="/support" className="text-blue-600">回到当前会话</a></p>
          ) : (
            <SupportComposer askEmail={askEmail} canImage={mode === "user" || open} />
          )}
        </div>

        {mode === "guest" && !loggedIn && (
          <p className="text-center text-xs text-slate-400">
            游客会话保存在这个浏览器里，最后一条消息 90 天后自动删除。<a href="/login?next=/support" className="text-blue-600">登录</a>后可以把记录并入账号。
          </p>
        )}

        {mode === "user" && history.length > 1 && (
          <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <h2 className="mb-2 text-sm font-medium text-slate-600">历史会话</h2>
            <ul className="divide-y divide-slate-100">
              {history.map((h) => (
                <li key={h.id}>
                  <a href={h.status === "open" ? "/support" : `/support?c=${h.id}`} className="flex items-center gap-3 py-2 text-sm hover:text-blue-600">
                    <span className="w-20 shrink-0 text-xs text-slate-400">{relativeTime(h.last_message_at)}</span>
                    <span className="flex-1 truncate">{h.preview ?? "（无内容）"}</span>
                    {h.ticket_status && <span className="text-xs text-slate-500">{TICKET_STATUS_LABEL[h.ticket_status]}</span>}
                    {h.status === "open" && <span className="text-xs text-emerald-600">进行中</span>}
                    {h.unread > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[11px] text-white">{h.unread}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SiteShell>
  );
}
