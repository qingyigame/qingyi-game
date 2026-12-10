"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { BIO_MAX, PASSWORD_MIN, validateNickname, DEFAULT_AVATAR_COUNT } from "@qingyi/shared";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: string } | undefined;

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https";
  return `${proto}://${host}`;
}

/** 只允许站内相对地址，防止登录后被跳到别的网站 */
function safeNext(v: FormDataEntryValue | null, fallback = "/"): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

function captcha(form: FormData): string | undefined {
  const t = form.get("captcha");
  return typeof t === "string" && t ? t : undefined;
}

function authError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("captcha")) return "人机验证没通过，请重新验证后再试";
  if (m.includes("invalid login credentials")) return "邮箱或密码不正确";
  if (m.includes("email not confirmed")) return "邮箱还没验证，请先点击验证邮件里的链接";
  if (m.includes("rate limit") || m.includes("too many")) return "操作太频繁，请稍后再试";
  if (m.includes("already registered")) return "这个邮箱已经注册过了，请直接登录";
  if (m.includes("password")) return `密码不符合要求（至少 ${PASSWORD_MIN} 位）`;
  if (m.includes("email")) return "邮箱格式不正确";
  return "出错了，请稍后再试";
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (password.length < PASSWORD_MIN) return { error: `密码至少 ${PASSWORD_MIN} 位` };
  if (password !== form.get("password2")) return { error: "两次输入的密码不一致" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await siteOrigin()}/auth/callback?next=/onboarding`, captchaToken: captcha(form) },
  });
  if (error) return { error: authError(error.message) };
  // Supabase 后台关掉「确认邮箱」时注册直接登录，不发邮件，直接去填资料
  if (data.session) redirect("/onboarding");
  redirect(`/register/check-email?email=${encodeURIComponent(email)}`);
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
    options: { captchaToken: captcha(form) },
  });
  if (error || !data.user) return { error: authError(error?.message ?? "") };

  const { data: r } = await supabase.from("user_restrictions").select("banned_until").maybeSingle();
  if (r?.banned_until && new Date(r.banned_until) > new Date()) {
    await supabase.auth.signOut();
    return { error: "账号已被封禁。如需申诉，请联系客服。" };
  }
  const { data: isAdmin } = await supabase.rpc("am_i_admin");
  if (isAdmin) {
    await supabase.auth.signOut();
    return { error: "管理员账号不能登录前台，请到管理后台登录。" };
  }
  const { data: profile } = await supabase.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
  redirect(profile ? safeNext(form.get("next")) : "/onboarding");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(String(form.get("email") ?? "").trim(), {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/reset-password`,
    captchaToken: captcha(form),
  });
  if (error && error.message.toLowerCase().includes("captcha")) return { error: authError(error.message) };
  if (error && error.message.toLowerCase().includes("rate")) return { error: "操作太频繁，请稍后再试" };
  // 不论邮箱是否注册过都给同样提示，防止被人用来探测邮箱
  return { ok: "如果这个邮箱注册过，重置密码的邮件已经发出，请查收（也看看垃圾邮件）。" };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get("password") ?? "");
  if (password.length < PASSWORD_MIN) return { error: `密码至少 ${PASSWORD_MIN} 位` };
  if (password !== form.get("password2")) return { error: "两次输入的密码不一致" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message.toLowerCase().includes("session") ? "链接已失效，请重新申请重置密码" : authError(error.message) };
  redirect("/?reset=1");
}

export async function createProfile(_: FormState, form: FormData): Promise<FormState> {
  const nickname = String(form.get("nickname") ?? "").trim();
  const bad = validateNickname(nickname);
  if (bad) return { error: bad };
  const avatar = Number(form.get("avatar"));
  if (!Number.isInteger(avatar) || avatar < 1 || avatar > DEFAULT_AVATAR_COUNT) return { error: "请选择一个头像" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_my_profile", { p_nickname: nickname, p_default_avatar: avatar });
  if (error) {
    if (error.message.includes("昵称已被使用")) return { error: "这个昵称已经有人用了，换一个吧" };
    if (error.message.includes("资料已存在")) redirect("/");
    return { error: error.message || "出错了，请稍后再试" };
  }
  redirect("/");
}

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const nickname = String(form.get("nickname") ?? "").trim();
  const bio = String(form.get("bio") ?? "").trim();
  const bad = validateNickname(nickname);
  if (bad) return { error: bad };
  if ([...bio].length > BIO_MAX) return { error: `签名最多 ${BIO_MAX} 个字` };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", { p_nickname: nickname, p_bio: bio });
  if (error) {
    if (error.message.includes("昵称已被使用")) return { error: "这个昵称已经有人用了，换一个吧" };
    return { error: error.message || "保存失败" };
  }
  revalidatePath("/", "layout");
  return { ok: "已保存" };
}

export async function setAvatar(mediaId: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", { p_avatar_media_id: mediaId });
  if (error) return { error: error.message || "头像保存失败" };
  revalidatePath("/", "layout");
  return { ok: "头像已更新" };
}

export async function setDefaultAvatar(n: number): Promise<FormState> {
  if (!Number.isInteger(n) || n < 1 || n > DEFAULT_AVATAR_COUNT) return { error: "头像无效" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", { p_default_avatar: n });
  if (error) return { error: error.message || "头像保存失败" };
  revalidatePath("/", "layout");
  return { ok: "头像已更新" };
}
