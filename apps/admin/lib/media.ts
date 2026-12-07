import { env } from "cloudflare:workers";

type MediaEnv = { PUBLIC_BUCKET?: R2Bucket; PRIVATE_BUCKET?: R2Bucket; R2_PUBLIC_BASE_URL?: string };

export function mediaEnv(): MediaEnv {
  return env as unknown as MediaEnv;
}

/** 公开桶里文件的访问地址 */
export function publicUrl(objectKey: string): string {
  return `${(mediaEnv().R2_PUBLIC_BASE_URL ?? "").replace(/\/$/, "")}/${objectKey}`;
}
