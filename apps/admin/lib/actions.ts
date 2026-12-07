"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";

export type FormState = { error?: string; ok?: string } | undefined;

export type Enrollment = { factorId: string; qr: string; secret: string } | { error: string };

function authError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("captcha")) return "人机验证没通过，请重新验证后再试";
  if (m.includes("invalid login credentials")) return "邮箱或密码不正确";
  if (m.includes("email not confirmed")) return "邮箱还没验证";
  if (m.includes("rate limit") || m.includes("too many")) return "尝试太频繁，请稍后再试";
  if (m.includes("invalid totp") || m.includes("code")) return "验证码不对或已过期，请看 App 里最新的 6 位数字";
  return "出错了，请稍后再试";
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const token = form.get("captcha");
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
    options: { captchaToken: typeof token === "string" && token ? token : undefined },
  });
  if (error) return { error: authError(error.message) };

  const { data: isAdmin } = await supabase.rpc("am_i_admin");
  if (!isAdmin) {
    await supabase.auth.signOut();
    return { error: "这个账号没有后台权限" };
  }
  redirect("/mfa");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** 第一次登录：生成二维码。先清掉之前没完成的绑定，避免越积越多。 */
export async function startEnroll(): Promise<Enrollment> {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("am_i_admin");
  if (!isAdmin) return { error: "请先登录管理员账号" };
  const { data: list } = await supabase.auth.mfa.listFactors();
  if (list?.totp.length) return { error: "已经绑定过验证器，请直接输入验证码" };
  for (const f of list?.all ?? []) {
    if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `qingyi-admin-${Date.now()}`,
    issuer: "青衣游戏后台",
  });
  if (error || !data) return { error: authError(error?.message ?? "") };
  const qr = data.totp.qr_code.startsWith("data:") ? data.totp.qr_code : `data:image/svg+xml;utf-8,${data.totp.qr_code}`;
  return { factorId: data.id, qr, secret: data.totp.secret };
}

/** 输入 6 位验证码：绑定时用新验证器，平时用已绑定的那个。成功后会话升级为 aal2。 */
export async function verifyCode(_: FormState, form: FormData): Promise<FormState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "请输入 6 位数字" };
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("am_i_admin");
  if (!isAdmin) return { error: "请先登录管理员账号" };

  let factorId = String(form.get("factorId") ?? "");
  if (!factorId) {
    const { data: list } = await supabase.auth.mfa.listFactors();
    factorId = list?.totp[0]?.id ?? "";
    if (!factorId) return { error: "还没绑定验证器，请刷新页面" };
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: authError(error.message) };
  redirect("/");
}
