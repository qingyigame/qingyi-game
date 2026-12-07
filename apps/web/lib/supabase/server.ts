import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";
import { r2Env } from "@/lib/r2";

export function publicUrl(objectKey: string): string {
  return `${(r2Env().R2_PUBLIC_BASE_URL ?? "").replace(/\/$/, "")}/${objectKey}`;
}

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
  profile: {
    nickname: string;
    player_code: string;
    bio: string;
    default_avatar: number | null;
    avatar_url: string | null;
    nickname_changed_at: string | null;
  } | null;
};

/** 当前登录用户和他的资料；没登录返回 null。同一次请求里只查一次。 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const { data: p } = await supabase
    .from("profiles")
    .select("nickname, player_code, bio, default_avatar, avatar:media!profiles_avatar_media_id_fkey(object_key)")
    .eq("id", claims.sub)
    .maybeSingle();
  // nickname_changed_at 不在公开字段里，本人的另外读
  const { data: own } = p ? await supabase.rpc("get_my_profile_meta") : { data: null };
  const avatar = (p?.avatar as unknown as { object_key: string } | null) ?? null;
  return {
    id: claims.sub,
    email: (claims.email as string | undefined) ?? null,
    profile: p
      ? {
          nickname: p.nickname,
          player_code: p.player_code,
          bio: p.bio,
          default_avatar: p.default_avatar,
          avatar_url: avatar ? publicUrl(avatar.object_key) : null,
          nickname_changed_at: (own as { nickname_changed_at: string | null }[] | null)?.[0]?.nickname_changed_at ?? null,
        }
      : null,
  };
});
