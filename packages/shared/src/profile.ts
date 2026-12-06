// 玩家资料规则（2026-12-07 数据库设计 D1 确认）。数据库里有同样的约束，这里用于前端提前提示。

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;
export const BIO_MAX = 60;
export const DEFAULT_AVATAR_COUNT = 20;
export const PASSWORD_MIN = 8;

/** 昵称保留词（Q6），玩家不能用来冒充官方 */
export const NICKNAME_RESERVED = ["官方", "运营组", "管理员", "客服", "admin", "official"] as const;

/** 返回错误提示；合法时返回 null */
export function validateNickname(raw: string): string | null {
  const v = raw.trim();
  const len = [...v].length;
  if (len < NICKNAME_MIN || len > NICKNAME_MAX) return `昵称需要 ${NICKNAME_MIN}–${NICKNAME_MAX} 个字`;
  const normalized = v.replace(/\s/g, "").toLowerCase();
  if (NICKNAME_RESERVED.some((w) => normalized.includes(w))) return "昵称不能包含「官方」「运营组」「管理员」「客服」等词";
  return null;
}

/** 系统默认头像的颜色（没有上传头像时显示），编号 1–20 */
export function defaultAvatarColor(n: number): string {
  const hue = ((n - 1) * 360) / DEFAULT_AVATAR_COUNT;
  return `hsl(${hue} 65% 55%)`;
}
