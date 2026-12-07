import type { PostSort } from "@qingyi/shared";
import { createClient, publicUrl } from "@/lib/supabase/server";

/** 作者：玩家或官方账号（数据库 private.author_json） */
export type Author = {
  type: "user" | "official";
  id?: string | number;
  name: string;
  player_code?: string;
  avatar_key: string | null;
  default_avatar?: number | null;
};

export type PostItem = {
  id: number;
  game_id: number;
  game_name: string;
  game_slug: string;
  game_icon: string | null;
  category: string;
  title: string;
  excerpt: string;
  images: string[];
  author: Author;
  like_count: number;
  comment_count: number;
  created_at: string;
  edited_at: string | null;
  sort_value: string;
};

type Row = Omit<PostItem, "game_icon" | "images"> & { game_icon_key: string | null; image_keys: string[] };

export function authorAvatar(a: Author | null): string | null {
  return a?.avatar_key ? publicUrl(a.avatar_key) : null;
}

export async function listPosts(opts: {
  gameId?: number | null; sort: PostSort; category?: string | null; cursor?: string; limit?: number;
}): Promise<{ posts: PostItem[]; next: string | null }> {
  const supabase = await createClient();
  const limit = opts.limit ?? 20;
  let afterValue: string | null = null;
  let afterId: number | null = null;
  if (opts.cursor) {
    const i = opts.cursor.lastIndexOf("|");
    const id = Number(opts.cursor.slice(i + 1));
    if (i > 0 && Number.isInteger(id)) {
      afterValue = opts.cursor.slice(0, i);
      afterId = id;
    }
  }
  const { data, error } = await supabase.rpc("list_posts", {
    p_game_id: opts.gameId ?? null,
    p_sort: opts.sort,
    p_category: opts.category || null,
    p_after_value: afterValue,
    p_after_id: afterId,
    p_limit: limit,
  });
  if (error) {
    console.error(JSON.stringify({ event: "list_posts_failed", message: error.message }));
    return { posts: [], next: null };
  }
  const posts = ((data ?? []) as Row[]).map((r) => ({
    ...r,
    game_icon: r.game_icon_key ? publicUrl(r.game_icon_key) : null,
    images: (r.image_keys ?? []).map(publicUrl),
  }));
  const last = posts[posts.length - 1];
  return { posts, next: posts.length === limit && last ? `${last.sort_value}|${last.id}` : null };
}

export type PostDetail = {
  id: number; game_id: number; game_name: string; game_slug: string; game_icon: string | null; game_status: string;
  category: string; title: string; body: string; images: string[]; media_ids: string[]; author: Author;
  like_count: number; comment_count: number; favorite_count: number;
  created_at: string; edited_at: string | null; is_deleted: boolean; liked: boolean; favorited: boolean; is_mine: boolean;
};

export async function getPost(id: number): Promise<PostDetail | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_post", { p_id: id });
  const r = (data as (Omit<PostDetail, "game_icon" | "images"> & { game_icon_key: string | null; image_keys: string[] })[] | null)?.[0];
  if (!r) return null;
  return { ...r, game_icon: r.game_icon_key ? publicUrl(r.game_icon_key) : null, images: (r.image_keys ?? []).map(publicUrl) };
}

export type Reply = {
  id: number; body: string; image_key: string | null; author: Author; reply_to: string | null;
  like_count: number; created_at: string; is_deleted: boolean; liked: boolean; is_mine: boolean;
};
export type CommentItem = {
  id: number; body: string; image_key: string | null; author: Author; like_count: number; reply_count: number;
  created_at: string; is_deleted: boolean; liked: boolean; is_mine: boolean; replies: Reply[];
};

export async function listComments(postId: number, cursor?: string): Promise<{ comments: CommentItem[]; next: string | null }> {
  const supabase = await createClient();
  let at: string | null = null;
  let id: number | null = null;
  if (cursor) {
    const i = cursor.lastIndexOf("|");
    if (i > 0 && Number.isInteger(Number(cursor.slice(i + 1)))) {
      at = cursor.slice(0, i);
      id = Number(cursor.slice(i + 1));
    }
  }
  const { data } = await supabase.rpc("list_comments", { p_post_id: postId, p_after_at: at, p_after_id: id, p_limit: 30 });
  const comments = (data ?? []) as CommentItem[];
  const last = comments[comments.length - 1];
  return { comments, next: comments.length === 30 && last ? `${last.created_at}|${last.id}` : null };
}
