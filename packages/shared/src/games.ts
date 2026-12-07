// 游戏资料规则（与数据库第 2 批迁移的约束一致）

export const GAME_NAME_MAX = 40;
export const GAME_SUMMARY_MAX = 100;
export const GAME_DESCRIPTION_MAX = 5000;
export const GAME_SLUG_MAX = 60;
export const GAME_SLUG_PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$";
export const GAME_BANNERS_MAX = 10;
export const GAME_SCREENSHOTS_MAX = 20;
export const REVIEW_CONTENT_MAX = 1000;

export type GameStatus = "draft" | "published" | "unpublished" | "deleted";

export const GAME_STATUS_LABEL: Record<GameStatus, string> = {
  draft: "草稿",
  published: "已上架",
  unpublished: "已下架",
  deleted: "已删除",
};

/** 平均分（0–10，保留 1 位小数）；没有评价返回 null */
export function averageRating(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

/** 评分等级（PRD 3.2） */
export function ratingLabel(avg: number): string {
  if (avg < 3) return "非常差";
  if (avg < 5) return "较差";
  if (avg < 7) return "一般";
  if (avg < 9) return "不错";
  return "非常优秀";
}

/** 游戏库排序方式 */
export const GAME_SORTS = [
  { key: "weighted", label: "综合" },
  { key: "latest", label: "最新上架" },
  { key: "newest", label: "最新收录" },
  { key: "rating", label: "评分最高" },
  { key: "name", label: "名称" },
] as const;
export type GameSort = (typeof GAME_SORTS)[number]["key"];
