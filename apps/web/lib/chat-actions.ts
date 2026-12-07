"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type ChatState = { error?: string; sent?: number } | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^QY[0-9]{6,8}$/;

async function client() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login?next=/messages");
  return supabase;
}

function back(path: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

/** 发私信或群消息（文字或 1 张图） */
export async function sendMessage(_: ChatState, form: FormData): Promise<ChatState> {
  const kind = String(form.get("kind"));
  const id = Number(form.get("id"));
  const body = String(form.get("body") ?? "").trim();
  const media = String(form.get("media_id") ?? "");
  if (!body && !UUID.test(media)) return { error: "写点什么吧" };
  if (body.length > 1000) return { error: "消息不能超过 1000 字" };
  const supabase = await client();
  const args = { p_body: body, p_media_id: UUID.test(media) ? media : null };
  const { error } = kind === "dm"
    ? await supabase.rpc("send_direct_message", { p_conversation_id: id, ...args })
    : await supabase.rpc("send_group_message", { p_group_id: id, ...args });
  if (error) return { error: error.message || "发送失败" };
  return { sent: Date.now() };
}

/** 消息操作：recall 撤回 / hide 只对自己删除 / delete 群主管理员删除 */
export async function messageAction(form: FormData) {
  const kind = String(form.get("kind"));
  const op = String(form.get("op"));
  const id = Number(form.get("message_id"));
  const page = kind === "dm" ? `/chat/${form.get("id")}` : `/groups/${form.get("id")}`;
  const supabase = await client();
  const fn = kind === "dm"
    ? ({ recall: "recall_direct_message", hide: "hide_direct_message" } as Record<string, string>)[op]
    : ({ recall: "recall_group_message", hide: "hide_group_message", delete: "delete_group_message" } as Record<string, string>)[op];
  if (!fn) redirect(page);
  const { error } = await supabase.rpc(fn, { p_id: id });
  if (error) back(page, { error: error.message });
  redirect(page);
}

export async function openDm(form: FormData) {
  const code = String(form.get("code"));
  if (!CODE.test(code)) redirect("/messages");
  const supabase = await client();
  const { data, error } = await supabase.rpc("open_direct_conversation", { p_player_code: code });
  if (error) back(`/u/${code}`, { error: error.message });
  redirect(`/chat/${data}`);
}

export async function dmSettings(form: FormData) {
  const id = Number(form.get("id"));
  const op = String(form.get("op"));
  const supabase = await client();
  if (op === "clear") {
    await supabase.rpc("clear_direct_conversation", { p_conversation_id: id });
    redirect("/messages");
  }
  await supabase.rpc("set_direct_muted", { p_conversation_id: id, p_muted: op === "mute" });
  redirect(`/chat/${id}`);
}

function codes(form: FormData): string[] {
  return form.getAll("codes").map(String).filter((c) => CODE.test(c));
}

export async function createGroup(form: FormData) {
  const supabase = await client();
  const { data, error } = await supabase.rpc("create_group", { p_name: String(form.get("name") ?? "").trim(), p_invite_codes: codes(form) });
  if (error) back("/groups/new", { error: error.message });
  redirect(`/groups/${data}`);
}

export async function inviteToGroup(form: FormData) {
  const id = Number(form.get("id"));
  const supabase = await client();
  const { data, error } = await supabase.rpc("invite_to_group", { p_group_id: id, p_codes: codes(form) });
  if (error) back(`/groups/${id}/settings`, { error: error.message });
  back(`/groups/${id}/settings`, { ok: `已发出 ${data} 条邀请，对方同意后入群` });
}

export async function respondGroupInvitation(form: FormData) {
  const id = Number(form.get("id"));
  const op = String(form.get("op"));
  const supabase = await client();
  const { data, error } = await supabase.rpc("respond_group_invitation", { p_id: id, p_action: op });
  if (error) back("/messages?tab=friend", { error: error.message });
  if (op === "accept") redirect(`/groups/${data}`);
  back("/messages?tab=friend", { ok: "已拒绝" });
}

/** 群设置页的各种操作 */
export async function groupAction(form: FormData) {
  const id = Number(form.get("id"));
  const op = String(form.get("op"));
  const code = String(form.get("code") ?? "");
  const page = `/groups/${id}/settings`;
  const supabase = await client();
  let res: { error: { message: string } | null } = { error: null };
  switch (op) {
    case "rename": res = await supabase.rpc("update_group", { p_group_id: id, p_name: String(form.get("name") ?? "") }); break;
    case "invite_on": res = await supabase.rpc("update_group", { p_group_id: id, p_allow_member_invite: true }); break;
    case "invite_off": res = await supabase.rpc("update_group", { p_group_id: id, p_allow_member_invite: false }); break;
    case "admin_on": res = await supabase.rpc("set_group_admin", { p_group_id: id, p_player_code: code, p_admin: true }); break;
    case "admin_off": res = await supabase.rpc("set_group_admin", { p_group_id: id, p_player_code: code, p_admin: false }); break;
    case "remove": res = await supabase.rpc("remove_group_member", { p_group_id: id, p_player_code: code }); break;
    case "transfer": res = await supabase.rpc("transfer_group_owner", { p_group_id: id, p_player_code: code }); break;
    case "mute": res = await supabase.rpc("set_group_muted", { p_group_id: id, p_muted: true }); break;
    case "unmute": res = await supabase.rpc("set_group_muted", { p_group_id: id, p_muted: false }); break;
    case "leave": res = await supabase.rpc("leave_group", { p_group_id: id }); if (!res.error) back("/messages", { ok: "已退出群聊" }); break;
    case "dissolve": res = await supabase.rpc("dissolve_group", { p_group_id: id }); if (!res.error) back("/messages", { ok: "群聊已解散" }); break;
  }
  if (res.error) back(page, { error: res.error.message });
  back(page, { ok: "已保存" });
}
