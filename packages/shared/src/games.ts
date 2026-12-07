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
