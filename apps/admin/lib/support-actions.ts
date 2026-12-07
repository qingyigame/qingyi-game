"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";

function str(form: FormData, k: string): string {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function back(path: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 心跳：后台每 30 秒一次（PRD 6.3）。返回现在算不算有客服在线 */
export async function heartbeat(status: "online" | "away" | "offline"): Promise<{ agentOnline: boolean } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_support_heartbeat", { p_status: status });
  if (error) return { error: error.message };
  return { agentOnline: Boolean((data as { agent_online: boolean }).agent_online) };
}

export type ReplyState = { error?: string; sent?: number } | undefined;

export async function reply(_: ReplyState, form: FormData): Promise<ReplyState> {
  const conv = str(form, "conversation_id");
  const body = str(form, "body");
  const media = str(form, "media_id");
  if (!UUID.test(conv)) return { error: "会话无效" };
  if (!body && !UUID.test(media)) return { error: "写点什么吧" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_support_reply", {
    p_conversation_id: conv, p_body: body, p_media_id: UUID.test(media) ? media : null,
  });
  if (error) return { error: error.message || "发送失败" };
  return { sent: Date.now() };
}

export async function setTicketStatus(form: FormData) {
  const conv = str(form, "conversation_id");
  const page = `/support?c=${conv}`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_ticket_status", {
    p_ticket_id: Number(str(form, "ticket_id")), p_status: str(form, "status"), p_note: str(form, "note") || null,
  });
  if (error) back(page, { error: error.message || "操作失败" });
  back(page, { ok: "工单已更新" });
}

export async function openTicket(form: FormData) {
  const conv = str(form, "conversation_id");
  const page = `/support?c=${conv}`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_support_open_ticket", { p_conversation_id: conv, p_subject: str(form, "subject") || null });
  if (error) back(page, { error: error.message || "建单失败" });
  back(page, { ok: "已转为工单" });
}

export async function closeConversation(form: FormData) {
  const conv = str(form, "conversation_id");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_close_support_conversation", { p_conversation_id: conv });
  if (error) back(`/support?c=${conv}`, { error: error.message || "操作失败" });
  back(`/support?c=${conv}`, { ok: "会话已结束" });
}
