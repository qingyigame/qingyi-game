// 后台里的时间一律按北京时间（UTC+8）显示和输入（Q16）。

const OFFSET = 8 * 60 * 60 * 1000;

/** 数据库时间 → <input type="datetime-local"> 的值（北京时间） */
export function toBeijingInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + OFFSET).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> 的值（北京时间）→ 带时区的时间字符串；空值返回 null */
export function fromBeijingInput(v: FormDataEntryValue | null): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? `${s}:00+08:00` : null;
}

/** 显示用：2026-12-07 12:30 */
export function formatBeijing(iso: string | null | undefined): string {
  return iso ? toBeijingInput(iso).replace("T", " ") : "—";
}
