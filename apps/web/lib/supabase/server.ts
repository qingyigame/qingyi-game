import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";

/** 服务端组件、Server Action、路由里用：带上当前访客的登录 Cookie。 */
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

export type CurrentUser = {
  id: string;
  email: string | null;
  profile: { nickname: string; player_code: string; default_avatar: number | null; avatar_media_id: string | null } | null;
};

/** 当前登录用户和他的资料；没登录返回 null。 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname, player_code, default_avatar, avatar_media_id")
    .eq("id", claims.sub)
    .maybeSingle();
  return { id: claims.sub, email: (claims.email as string | undefined) ?? null, profile: profile ?? null };
}
