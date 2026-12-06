import { AwsClient } from "aws4fetch";
import { env } from "cloudflare:workers";

// R2 的 S3 兼容接口签名。密钥只存在 Cloudflare 加密变量（secret）里，从不发给浏览器。
type R2Env = {
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_PUBLIC_BUCKET?: string;
  R2_PRIVATE_BUCKET?: string;
  R2_PUBLIC_BASE_URL?: string;
  UPLOAD_TEST_ENABLED?: string;
};

export function r2Env(): R2Env {
  return env as unknown as R2Env;
}

/** 阶段 2 还没有登录功能，上传测试只在打开开关时可用。 */
export function uploadTestEnabled(): boolean {
  return r2Env().UPLOAD_TEST_ENABLED === "1";
}

export function bucketName(kind: "public" | "private"): string {
  const e = r2Env();
  const name = kind === "public" ? e.R2_PUBLIC_BUCKET : e.R2_PRIVATE_BUCKET;
  return name || (kind === "public" ? "qingyi-public" : "qingyi-private");
}

function client() {
  const e = r2Env();
  if (!e.R2_ACCOUNT_ID || !e.R2_ACCESS_KEY_ID || !e.R2_SECRET_ACCESS_KEY) {
    throw new Error("R2 密钥未配置");
  }
  return {
    accountId: e.R2_ACCOUNT_ID,
    aws: new AwsClient({
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      service: "s3",
      region: "auto",
    }),
  };
}

/**
 * 生成限时上传链接。Content-Type 和 Content-Length 都写进签名，
 * 浏览器上传的类型或大小和申请时不一致，R2 会直接拒绝。
 */
export async function presignPut(opts: {
  bucket: string;
  key: string;
  contentType: string;
  contentLength: number;
  expiresSeconds?: number;
}): Promise<string> {
  const { accountId, aws } = client();
  const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${opts.bucket}/${opts.key}`);
  url.searchParams.set("X-Amz-Expires", String(opts.expiresSeconds ?? 300));
  const signed = await aws.sign(
    new Request(url, {
      method: "PUT",
      headers: {
        "Content-Type": opts.contentType,
        "Content-Length": String(opts.contentLength),
      },
    }),
    { aws: { signQuery: true, allHeaders: true } },
  );
  return signed.url;
}

/** 生成限时读取链接（私有桶用）。 */
export async function presignGet(bucket: string, key: string, expiresSeconds = 300): Promise<string> {
  const { accountId, aws } = client();
  const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`);
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const signed = await aws.sign(new Request(url, { method: "GET" }), { aws: { signQuery: true } });
  return signed.url;
}

const EXT: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
};

/** 随机、不可预测的文件路径，例如 posts/2026/12/9f3c…e1.webp */
export function newObjectKey(purpose: string, contentType: string, now = new Date()): string {
  const id = crypto.randomUUID().replaceAll("-", "");
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${purpose}/${y}/${m}/${id}.${EXT[contentType] ?? "bin"}`;
}
