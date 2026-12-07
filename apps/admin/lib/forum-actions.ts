"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";
import { fromBeijingInput } from "./time";

function str(form: FormData, k: string): string {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function back(path: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

/** 处理举报：处理中 / 删除内容 / 处罚 / 已处理 / 不予处理 / 备注 */
export async function handleReport(form: FormData) {
  const id = Number(str(form, "report_id"));
  const action = str(form, "action");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_handle_report", {
    p_report_id: id,
    p_action: action,
    p_note: str(form, "note") || null,
    p_penalty_type: action === "penalty" ? str(form, "penalty_type") : null,
    p_penalty_ends_at: action === "penalty" ? fromBeijingInput(form.get("ends_at")) : null,
  });
  if (error) back(`/reports/${id}`, { error: error.message || "操作失败" });
  back(`/reports/${id}`, { ok: "已记录" });
}

export async function adminDeletePost(form: FormData) {
  const id = Number(str(form, "post_id"));
  const reason = str(form, "reason");
  const to = str(form, "back") || "/posts";
  if (!reason) back(to, { error: "请写删除原因" });
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_post", { p_id: id, p_reason: reason });
  if (error) back(to, { error: error.message || "删除失败" });
  back(to, { ok: `帖子 #${id} 已删除` });
}

export async function createOfficialPost(form: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_official_post", {
    p_game_id: Number(str(form, "game_id")),
    p_category: str(form, "category"),
    p_title: str(form, "title"),
    p_body: String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim(),
    p_media_ids: [],
  });
  if (error) back("/posts", { error: error.message || "发布失败" });
  back("/posts", { ok: `官方帖 #${data} 已发布` });
}

export async function officialComment(form: FormData) {
  const postId = Number(str(form, "post_id"));
  const parentId = Number(str(form, "parent_id")) || null;
  const to = str(form, "back") || "/posts";
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_official_comment", {
    p_post_id: postId, p_body: str(form, "body"), p_parent_id: parentId,
  });
  if (error) back(to, { error: error.message || "回复失败" });
  back(to, { ok: "已用官方账号回复" });
}

/** 发系统通知：玩家 ID 留空 = 全站；发布时间留空 = 立即 */
export async function sendSystemNotification(form: FormData) {
  const codes = str(form, "codes").split(/[\s,，、]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_send_system_notification", {
    p_title: str(form, "title"),
    p_body: String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim(),
    p_player_codes: codes.length ? codes : null,
    p_publish_at: fromBeijingInput(form.get("publish_at")),
    p_media_id: null,
  });
  if (error) back("/notifications", { error: error.message || "发送失败" });
  back("/notifications", { ok: "通知已保存" });
}

export async function revokeSystemNotification(form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_revoke_system_notification", { p_id: Number(str(form, "id")) });
  if (error) back("/notifications", { error: error.message || "撤回失败" });
  back("/notifications", { ok: "已撤回" });
}
