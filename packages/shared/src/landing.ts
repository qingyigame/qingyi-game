// 游戏专属页：按钮名称、设备判断和下载按钮排序（设计文档 4.3）。

export type GameButton = "android" | "ios" | "pc" | "register" | "player_center";
export type DeviceKind = "android" | "ios" | "desktop";
type Download = "android" | "ios" | "pc";

export const GAME_BUTTON_LABEL: Record<GameButton, string> = {
  android: "安卓下载",
  ios: "iOS 下载",
  pc: "PC 下载",
  register: "注册账号",
  player_center: "玩家中心",
};

/** 按 User-Agent 判断设备。iPad 当电脑（设计文档第 6 节）。 */
export function detectDevice(userAgent: string): DeviceKind {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPod/.test(userAgent)) return "ios";
  return "desktop";
}

/** 只返回填了链接的下载按钮：设备对应的排第一、最亮；电脑没有 PC 时安卓和 iOS 一样亮。 */
export function orderDownloads(
  device: DeviceKind,
  links: { android?: string | null; ios?: string | null; pc?: string | null },
): { button: Download; href: string; primary: boolean }[] {
  const has = (["android", "ios", "pc"] as const).filter((b) => links[b]);
  const mine: Download = device === "desktop" ? "pc" : device;
  const ordered = has.includes(mine) ? [mine, ...has.filter((b) => b !== mine)] : has;
  const allPrimary = device === "desktop" && !has.includes("pc");
  return ordered.map((b, i) => ({ button: b, href: links[b]!, primary: i === 0 || allPrimary }));
}

export type ClickEvent = { game_id: number; button: GameButton; device: "mobile" | "desktop" };

/** 校验 /api/games/click 的请求体；不合法返回 null。数据库函数还会再校验一次。 */
export function parseClick(body: string): ClickEvent | null {
  if (body.length > 200) return null;
  let v: unknown;
  try { v = JSON.parse(body); } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const { game_id, button, device } = v as Record<string, unknown>;
  if (!Number.isSafeInteger(game_id) || (game_id as number) <= 0) return null;
  if (typeof button !== "string" || !Object.hasOwn(GAME_BUTTON_LABEL, button)) return null;
  if (device !== "mobile" && device !== "desktop") return null;
  return { game_id: game_id as number, button: button as GameButton, device };
}
