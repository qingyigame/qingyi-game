/** 游戏公告正文：activities.body 存成 {"text": "…"}；格式不对时当空正文 */
export function noticeText(body: unknown): string {
  const t = body && typeof body === "object" ? (body as { text?: unknown }).text : undefined;
  return typeof t === "string" ? t : "";
}
