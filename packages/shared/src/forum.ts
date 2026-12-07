// 论坛规则（与数据库第 3 批迁移的约束一致，PRD 3.3 / 3.4、Q10–Q12、Q18）

export const POST_TITLE_MAX = 40;
export const POST_BODY_MAX = 10000;
export const POST_IMAGES_MAX = 9;
export const COMMENT_BODY_MAX = 1000;
export const MENTIONS_MAX = 5;
export const REPORT_DETAIL_MAX = 500;

export type PostCategory = "general" | "guide" | "announcement" | "event" | "code" | "help" | "recruit";

export const POST_CATEGORIES: { key: PostCategory; label: string; officialOnly?: boolean }[] = [
  { key: "general", label: "综合" },
  { key: "guide", label: "攻略" },
  { key: "announcement", label: "游戏公告", officialOnly: true },
  { key: "event", label: "活动" },
  { key: "code", label: "兑换码" },
  { key: "help", label: "求助" },
  { key: "recruit", label: "招募" },
];

export function categoryLabel(c: string): string {
  return POST_CATEGORIES.find((x) => x.key === c)?.label ?? c;
}

export type PostSort = "hot" | "new" | "comments" | "likes";
export const POST_SORTS: { key: PostSort; label: string }[] = [
  { key: "hot", label: "综合推荐" },
  { key: "new", label: "最新发布" },
  { key: "comments", label: "最多评论" },
  { key: "likes", label: "最多点赞" },
];

export type ReportReason = "spam" | "abuse" | "porn" | "illegal" | "fraud" | "cheat" | "other";
export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: "spam", label: "广告刷屏" },
  { key: "abuse", label: "辱骂攻击" },
  { key: "porn", label: "色情低俗" },
  { key: "illegal", label: "违法违规" },
  { key: "fraud", label: "诈骗" },
  { key: "cheat", label: "外挂 / 代练 / 交易" },
  { key: "other", label: "其他" },
];

export const REPORT_STATUS_LABEL: Record<string, string> = {
  pending: "待处理",
  processing: "处理中",
  resolved: "已处理",
  rejected: "不予处理",
};

/** 把正文拆成文字段和图片占位符 [图1]…[图9] */
export function splitPostBody(body: string): ({ text: string } | { image: number })[] {
  const out: ({ text: string } | { image: number })[] = [];
  const re = /\[图([1-9])\]/g;
  let last = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    if (m.index > last) out.push({ text: body.slice(last, m.index) });
    out.push({ image: Number(m[1]) });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last) });
  return out;
}

/** 北京时间的「刚刚 / x 分钟前 / x 小时前 / 月-日 / 年-月-日」 */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime();
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  const d = new Date(t + 8 * 3600_000).toISOString();
  const thisYear = new Date(now + 8 * 3600_000).toISOString().slice(0, 4);
  return d.slice(0, 4) === thisYear ? d.slice(5, 10) : d.slice(0, 10);
}

export function reportReasonLabel(r: string): string {
  return REPORT_REASONS.find((x) => x.key === r)?.label ?? r;
}

export const PENALTY_TYPES: { key: string; label: string; needsEnd: boolean }[] = [
  { key: "warning", label: "警告", needsEnd: false },
  { key: "content_removed", label: "删除内容（记一次）", needsEnd: false },
  { key: "mute", label: "禁言", needsEnd: true },
  { key: "temp_ban", label: "临时封禁", needsEnd: true },
  { key: "perm_ban", label: "永久封禁", needsEnd: false },
];
