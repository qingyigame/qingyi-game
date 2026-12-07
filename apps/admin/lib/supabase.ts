import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseEnv } from "./supabase-env";

/** 服务端组件、Server Action 里用：带上当前访客的登录 Cookie。 */
export async function createClient() {
  const { url, key } = supabaseEnv();
  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // 服务端组件里不能写 Cookie；由 proxy.ts 负责刷新登录状态
        }
      },
    },
  });
}

/**
 * 后台登录进度：
 * - anon：没登录 → 去 /login
 * - not_admin：登录了但不是管理员（或已停用）→ 退出
 * - need_mfa：密码对了，还没过两步验证（aal1）→ 去 /mfa
 * - ok：已完成两步验证的管理员
 */
export type AdminStage = "anon" | "not_admin" | "need_mfa" | "ok";

export async function adminStage(): Promise<{ stage: AdminStage; email: string | null }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { stage: "anon", email: null };
  const email = (claims.email as string | undefined) ?? null;
  const { data: isAdmin } = await supabase.rpc("am_i_admin");
  if (!isAdmin) return { stage: "not_admin", email };
  return { stage: claims.aal === "aal2" ? "ok" : "need_mfa", email };
}

/** 后台页面开头调用：不是“已完成两步验证的管理员”就跳走。 */
export async function requireAdmin() {
  const s = await adminStage();
  if (s.stage === "anon") redirect("/login");
  if (s.stage === "not_admin") redirect("/login?denied=1");
  if (s.stage === "need_mfa") redirect("/mfa");
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { data: me } = await supabase
    .from("admin_users")
    .select("display_name, role")
    .eq("user_id", claims!.claims.sub)
    .single();
  return { email: s.email, displayName: me?.display_name ?? "管理员", role: me?.role ?? "" };
}
