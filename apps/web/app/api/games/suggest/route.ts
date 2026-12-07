import { listGames } from "@/lib/games";

export const dynamic = "force-dynamic";

// 搜索建议：最多 8 条（图标 + 名称）
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 30);
  if (!q) return Response.json({ items: [] });
  const { games } = await listGames({ mode: "weighted", query: q, limit: 8 });
  return Response.json(
    { items: games.map((g) => ({ slug: g.slug, name: g.name, icon: g.icon })) },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
