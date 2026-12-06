import { env } from "cloudflare:workers";

// Supabase 项目地址和 Publishable key 本来就是公开给浏览器的值，用普通变量配置。
export function supabaseEnv() {
  const e = env as unknown as { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string };
  if (!e.SUPABASE_URL || !e.SUPABASE_PUBLISHABLE_KEY) throw new Error("Supabase 地址或 Publishable key 未配置");
  return { url: e.SUPABASE_URL, key: e.SUPABASE_PUBLISHABLE_KEY };
}
