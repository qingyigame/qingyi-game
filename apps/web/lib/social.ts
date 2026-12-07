import { cache } from "react";
import { createClient, publicUrl } from "@/lib/supabase/server";

export type UnreadCounts = { reply: number; like: number; friend: number; system: number };

/** 消息中心四个入口的未读数；没登录返回 null。同一次请求只查一次 */
export const getUnreadCounts = cache(async (): Promise<UnreadCounts | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return null;
  const { data } = await supabase.rpc("my_unread_counts");
  return ((data as UnreadCounts[] | null)?.[0]) ?? { reply: 0, like: 0, friend: 0, system: 0 };
});

export type RelationUser = { player_code: string; nickname: string; bio: string; avatar: string | null; default_avatar: number | null; at: string };

export async function listRelations(code: string, kind: string, after?: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_relations", {
    p_player_code: code, p_kind: kind, p_after_at: after || null, p_limit: 30,
  });
  const users = ((data ?? []) as (Omit<RelationUser, "avatar"> & { avatar_key: string | null })[])
    .map((u) => ({ ...u, avatar: u.avatar_key ? publicUrl(u.avatar_key) : null }));
  return { users, error: error?.message ?? null, next: users.length === 30 ? users[29].at : null };
}
