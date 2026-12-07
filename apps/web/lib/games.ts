import { createClient, publicUrl } from "@/lib/supabase/server";

export type GameCard = {
  id: number;
  slug: string;
  name: string;
  summary: string;
  cover: string | null;
  icon: string | null;
  rating_sum: number;
  rating_count: number;
  tags: string[];
  sort_value: string;
};

type Row = Omit<GameCard, "cover" | "icon"> & { cover_key: string | null; icon_key: string | null };

export type ListOptions = {
  mode: "featured" | "today" | "weighted" | "latest" | "newest" | "rating" | "name";
  tagIds?: number[];
  query?: string;
  cursor?: string; // "sort_value|id"
  limit?: number;
};

/** 调用数据库 list_games，返回这一页和下一页的游标 */
export async function listGames(opts: ListOptions): Promise<{ games: GameCard[]; next: string | null }> {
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
  const { data, error } = await supabase.rpc("list_games", {
    p_mode: opts.mode,
    p_tag_ids: opts.tagIds ?? [],
    p_query: opts.query || null,
    p_after_value: afterValue,
    p_after_id: afterId,
    p_limit: limit,
  });
  if (error) {
    console.error(JSON.stringify({ event: "list_games_failed", message: error.message }));
    return { games: [], next: null };
  }
  const rows = (data ?? []) as Row[];
  const games = rows.map((r) => ({
    ...r,
    cover: r.cover_key ? publicUrl(r.cover_key) : null,
    icon: r.icon_key ? publicUrl(r.icon_key) : null,
  }));
  const last = games[games.length - 1];
  return { games, next: games.length === limit && last ? `${last.sort_value}|${last.id}` : null };
}

export type TagGroup = { id: number; name: string; tags: { id: number; name: string }[] };

export async function listTagGroups(): Promise<TagGroup[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tag_groups")
    .select("id, name, sort, tags(id, name, sort, is_active)")
    .eq("is_active", true)
    .order("sort")
    .order("id");
  return (data ?? [])
    .map((g) => ({
      id: g.id as number,
      name: g.name as string,
      tags: ((g.tags ?? []) as { id: number; name: string; sort: number; is_active: boolean }[])
        .filter((t) => t.is_active)
        .sort((a, b) => a.sort - b.sort || a.id - b.id)
        .map(({ id, name }) => ({ id, name })),
    }))
    .filter((g) => g.tags.length > 0);
}
