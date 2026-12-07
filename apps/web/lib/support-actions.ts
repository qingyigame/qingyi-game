"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { clearGuestToken, ensureGuestToken, readGuestToken, supportMode } from "@/lib/support";

export type SupportSendState = { error?: string; sent?: number } | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 给客服发消息：登录玩家走自己的账号；游客（含封禁账号）用 Cookie 令牌 */
export async function sendSupport(_: SupportSendState, form: FormData): Promise<SupportSendState> {
  const body = String(form.get("body") ?? "").trim();
  const media = String(form.get("media_id") ?? "");
  const email = String(form.get("email") ?? "").trim();
  if (!body && !UUID.test(media)) return { error: "写点什么吧" };
  if (body.length > 1000) return { error: "消息不能超过 1000 字" };
  const supabase = await createClient();
  const { mode } = await supportMode();
  const p_media_id = UUID.test(media) ? media : null;
  const { error } = mode === "user"
    ? await supabase.rpc("support_send", { p_body: body, p_media_id })
    : await supabase.rpc("guest_support_send", { p_token: await ensureGuestToken(), p_email: email, p_body: body, p_media_id });
  if (error) return { error: error.message || "发送失败" };
  return { sent: Date.now() };
}

/** 玩家结束当前会话（下次留言开新会话） */
export async function closeSupport() {
  const supabase = await createClient();
  await supabase.rpc("support_close");
  redirect("/support");
}

/** 登录后把游客时的会话并入账号 */
export async function claimGuestSupport() {
  const token = await readGuestToken();
  if (token) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("support_claim_guest", { p_token: token });
    if (error) redirect(`/support?error=${encodeURIComponent(error.message)}`);
    await clearGuestToken();
  }
  redirect("/support");
}

/** 不并入，直接丢弃游客会话的 Cookie */
export async function forgetGuestSupport() {
  await clearGuestToken();
  redirect("/support");
}
