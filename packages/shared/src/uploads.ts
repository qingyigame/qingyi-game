// 图片上传规则（2026-12-07 用户确认）。前端用来提前提示，服务端用来最终校验。

export type UploadPurpose = "avatar" | "post" | "chat" | "support" | "game";

export const ALLOWED_IMAGE_TYPES = ["image/webp", "image/jpeg", "image/png", "image/gif"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

const MB = 1024 * 1024;

export const UPLOAD_RULES: Record<
  UploadPurpose,
  { maxBytes: number; maxCount: number; bucket: "public" | "private" }
> = {
  avatar: { maxBytes: 1 * MB, maxCount: 1, bucket: "public" },
  post: { maxBytes: 5 * MB, maxCount: 9, bucket: "public" },
  chat: { maxBytes: 5 * MB, maxCount: 1, bucket: "private" },
  support: { maxBytes: 5 * MB, maxCount: 1, bucket: "private" },
  game: { maxBytes: 10 * MB, maxCount: Number.POSITIVE_INFINITY, bucket: "public" },
};

export function isUploadPurpose(v: unknown): v is UploadPurpose {
  return typeof v === "string" && v in UPLOAD_RULES;
}

export function isAllowedImageType(v: unknown): v is AllowedImageType {
  return typeof v === "string" && (ALLOWED_IMAGE_TYPES as readonly string[]).includes(v);
}

/** 浏览器压缩参数 */
export const COMPRESS = { maxSide: 2048, thumbSide: 400, quality: 0.82 } as const;

/**
 * 根据文件开头的字节判断真实图片类型（防止改扩展名）。
 * 至少传入前 12 个字节。识别不了返回 null。
 */
export function sniffImageType(head: Uint8Array): AllowedImageType | null {
  const b = head;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return "image/webp";
  return null;
}
