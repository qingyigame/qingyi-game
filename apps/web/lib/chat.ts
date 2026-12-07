import { createClient, publicUrl } from "@/lib/supabase/server";

export type Brief = { player_code: string; nickname: string; avatar_key: string | null; default_avatar: number | null };

export function briefAvatar(b: Brief | null): string | null {
  return b?.avatar_key ? publicUrl(b.avatar_key) : null;
}

export type DmItem = { id: number; other: Brief; last_message_at: string | null; last_preview: string | null; unread: number; muted: boolean };
export type GroupItem = {
  id: number; name: string; avatar_key: string | null; member_count: number; role: string;
  last_message_at: string | null; last_preview: string | null; unread: number; muted: boolean;
};
export type ChatMessage = {
  id: number; sender: Brief | null; sender_role?: string | null; is_mine: boolean; kind: string; body: string;
  media_id: string | null; recalled: boolean; deleted?: boolean; created_at: string; can_recall: boolean; can_delete?: boolean;
};

export async function listChats() {
  const supabase = await createClient();
  const [{ data: dms }, { data: groups }] = await Promise.all([
    supabase.rpc("list_direct_conversations"),
    supabase.rpc("list_my_groups"),
  ]);
  return { dms: (dms ?? []) as DmItem[], groups: (groups ?? []) as GroupItem[] };
}

/** 消息按时间正序返回（数据库按 id 倒序取最近 50 条） */
export async function listMessages(kind: "dm" | "group", id: number, before?: number) {
  const supabase = await createClient();
  const { data } = kind === "dm"
    ? await supabase.rpc("list_direct_messages", { p_conversation_id: id, p_before_id: before ?? null, p_limit: 50 })
    : await supabase.rpc("list_group_messages", { p_group_id: id, p_before_id: before ?? null, p_limit: 50 });
  const rows = ((data ?? []) as ChatMessage[]).reverse();
  return { messages: rows, olderThan: rows.length === 50 ? rows[0].id : null };
}

export async function getChatUnread(): Promise<{ direct: number; groups: number }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_chat_unread");
  return ((data as { direct: number; groups: number }[] | null)?.[0]) ?? { direct: 0, groups: 0 };
}
