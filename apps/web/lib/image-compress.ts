// 浏览器端图片压缩：缩到最长边 2048 像素并转成 WebP，同时生成 400 像素缩略图。
// GIF 动图不压缩（压缩会丢失动画），原样上传。
import { COMPRESS } from "@qingyi/shared";

export type Compressed = { blob: Blob; width: number; height: number };

async function encode(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Compressed> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持图片处理");
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await canvas.convertToBlob({ type: "image/webp", quality });
  return { blob, width, height };
}

export async function compressImage(file: File): Promise<{ main: Compressed | File; thumb: Compressed | null }> {
  if (file.type === "image/gif") return { main: file, thumb: null };
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const main = await encode(bitmap, COMPRESS.maxSide, COMPRESS.quality);
    const thumb = await encode(bitmap, COMPRESS.thumbSide, COMPRESS.quality);
    return { main, thumb };
  } finally {
    bitmap.close();
  }
}

/** 头像：缩到最长边 400 像素的 WebP（远小于 1 MB 上限）。 */
export async function compressAvatar(file: File): Promise<Compressed> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return await encode(bitmap, COMPRESS.thumbSide, COMPRESS.quality);
  } finally {
    bitmap.close();
  }
}
