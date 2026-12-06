import { UPLOAD_RULES, isAllowedImageType, isUploadPurpose } from "@qingyi/shared";
import { bucketName, newObjectKey, presignPut, r2Env, uploadTestEnabled } from "@/lib/r2";

export const dynamic = "force-dynamic";

// 申请上传链接。
// TODO(登录接入后)：检查登录、封禁状态、Turnstile；记录到 media 表（数据库设计确认后）。
export async function POST(request: Request) {
  if (!uploadTestEnabled()) return new Response("Not Found", { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求格式不正确" }, { status: 400 });
  }
  const { purpose, contentType, size } = (body ?? {}) as Record<string, unknown>;

  if (!isUploadPurpose(purpose)) return Response.json({ error: "未知的上传用途" }, { status: 400 });
  if (!isAllowedImageType(contentType)) {
    return Response.json({ error: "只支持 WebP、JPEG、PNG、GIF 图片" }, { status: 400 });
  }
  const rule = UPLOAD_RULES[purpose];
  if (typeof size !== "number" || !Number.isInteger(size) || size <= 0 || size > rule.maxBytes) {
    return Response.json(
      { error: `图片不能超过 ${Math.round(rule.maxBytes / 1024 / 1024)} MB` },
      { status: 400 },
    );
  }

  const bucket = bucketName(rule.bucket);
  const key = newObjectKey(purpose, contentType);
  let uploadUrl: string;
  try {
    uploadUrl = await presignPut({ bucket, key, contentType, contentLength: size });
  } catch (e) {
    console.error(JSON.stringify({ event: "upload_sign_failed", message: String(e) }));
    return Response.json({ error: "上传服务暂不可用" }, { status: 503 });
  }

  const publicBase = r2Env().R2_PUBLIC_BASE_URL;
  return Response.json({
    key,
    uploadUrl,
    publicUrl: rule.bucket === "public" && publicBase ? `${publicBase.replace(/\/$/, "")}/${key}` : null,
    expiresIn: 300,
  });
}
