"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const CODE = /^QY[0-9]{6,8}$/;

async function client(next: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect(`/login?next=${encodeURIComponent(next)}`);
  return supabase;
}

function back(path: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

/** 个人主页上的关系按钮：follow / unfollow / remove_friend / block / unblock */
export async function relationAction(form: FormData) {
  const code = String(form.get("code") ?? "");
  const op = String(form.get("op") ?? "");
  if (!CODE.test(code)) redirect("/");
  const page = `/u/${code}`;
  const supabase = await client(page);
  const fn = { follow: "follow", unfollow: "unfollow", remove_friend: "remove_friend", block: "block_user", unblock: "unblock_user" }[op];
  if (!fn) redirect(page);
  const args = fn === "follow" || fn === "unfollow" ? { p_player_code: code, p_official_id: null } : { p_player_code: code };
  const { error } = await supabase.rpc(fn, args);
  if (error) back(page, { error: error.message || "操作失败" });
  revalidatePath(page);
  const ok = { follow: "已关注", unfollow: "已取消关注", remove_friend: "已解除好友", block: "已拉黑，对方不能再关注你、加你好友、评论你的帖子", unblock: "已解除拉黑" }[op]!;
  back(page, { ok });
}

export async function sendFriendRequest(form: FormData) {
  const code = String(form.get("code") ?? "");
  if (!CODE.test(code)) redirect("/");
  const page = `/u/${code}`;
  const supabase = await client(page);
  const { error } = await supabase.rpc("send_friend_request", {
    p_player_code: code, p_message: String(form.get("message") ?? "").trim().slice(0, 100),
  });
  if (error) back(page, { error: error.message || "发送失败" });
  back(page, { ok: "好友验证已发送，对方 7 天内可以处理" });
}

/** 接受 / 拒绝 / 撤回好友验证 */
export async function respondFriendRequest(form: FormData) {
  const id = Number(form.get("id"));
  const op = String(form.get("op") ?? "");
  const to = String(form.get("back") ?? "/messages?tab=friend");
  const page = to.startsWith("/") && !to.startsWith("//") ? to : "/messages?tab=friend";
  const supabase = await client(page);
  const { error } = await supabase.rpc("respond_friend_request", { p_id: id, p_action: op });
  if (error) back(page, { error: error.message || "操作失败" });
  back(page, { ok: op === "accept" ? "已成为好友" : op === "reject" ? "已拒绝" : "已撤回" });
}

export async function savePrivacy(form: FormData) {
  const supabase = await client("/settings");
  const { data: auth } = await supabase.auth.getClaims();
  const { data: s } = await supabase.from("user_settings")
    .select("gender, birthday, location, gender_public, birthday_public, location_public")
    .eq("user_id", auth!.claims.sub).maybeSingle();
  const policy = String(form.get("dm_policy"));
  const { error } = await supabase.rpc("update_my_settings", {
    p_gender: s?.gender ?? null, p_birthday: s?.birthday ?? null, p_location: s?.location ?? null,
    p_gender_public: s?.gender_public ?? false, p_birthday_public: s?.birthday_public ?? false,
    p_location_public: s?.location_public ?? false,
    p_dm_policy: ["everyone", "following_only", "nobody"].includes(policy) ? policy : "everyone",
    p_notify_reply: form.get("notify_reply") === "on",
    p_notify_like: form.get("notify_like") === "on",
    p_notify_friend: form.get("notify_friend") === "on",
  });
  if (error) back("/settings", { error: error.message || "保存失败" });
  redirect("/settings?ok=" + encodeURIComponent("隐私与通知设置已保存") + "#privacy");
}

/** 关注 / 取消关注官方账号（Q14：可关注，不可私信） */
export async function officialFollow(form: FormData) {
  const id = Number(form.get("id"));
  const op = String(form.get("op"));
  const page = `/o/${id}`;
  const supabase = await client(page);
  const { error } = await supabase.rpc(op === "unfollow" ? "unfollow" : "follow", { p_player_code: null, p_official_id: id });
  if (error) back(page, { error: error.message || "操作失败" });
  redirect(page);
}
