import { cookies } from "next/headers";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

/** 游客客服令牌放在 httpOnly Cookie 里；数据库只存它的哈希（设计稿第 6 节、Q42） */
export const GUEST_COOKIE = "qy_support";
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;

export async function readGuestToken(): Promise<string | null> {
  const v = (await cookies()).get(GUEST_COOKIE)?.value;
  return v && TOKEN.test(v) ? v : null;
}

function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 只能在 Server Action / 路由里调用（要写 Cookie） */
export async function ensureGuestToken(): Promise<string> {
  const existing = await readGuestToken();
  if (existing) return existing;
  const token = newToken();
  (await cookies()).set(GUEST_COOKIE, token, {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90,
  });
  return token;
}

export async function clearGuestToken() {
  (await cookies()).delete(GUEST_COOKIE);
}

export type SupportMessage = {
  id: number;
  sender_type: "user" | "guest" | "agent" | "system";
  body: string;
  media_id: string | null;
  created_at: string;
  agent_name: string | null;
};

export type SupportState = {
  id: string | null;
  status?: "open" | "closed";
  agent_online: boolean;
  guest_email?: string | null;
  created_at?: string;
  ticket?: { id: number; status: TicketStatus } | null;
  messages?: SupportMessage[];
};

export type TicketStatus = "open" | "in_progress" | "waiting_user" | "resolved" | "closed";
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: "待处理", in_progress: "处理中", waiting_user: "等你回复", resolved: "已解决", closed: "已关闭",
};

export type SupportHistory = {
  id: string; status: string; created_at: string; last_message_at: string;
  preview: string | null; ticket_status: TicketStatus | null; unread: number;
};

/**
 * 当前访客用哪种身份联系客服：
 * user：已登录且未封禁；guest：没登录，或账号封禁中（Q28 以游客身份联系）。
 */
export async function supportMode(): Promise<{ mode: "user" | "guest"; banned: boolean; loggedIn: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { mode: "guest", banned: false, loggedIn: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("support_current");
  if (error?.message?.includes("游客身份")) return { mode: "guest", banned: true, loggedIn: true };
  return { mode: "user", banned: false, loggedIn: true };
}
