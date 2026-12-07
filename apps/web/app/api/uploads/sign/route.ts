import { UPLOAD_RULES, isAllowedImageType, isUploadPurpose } from "@qingyi/shared";
import { bucketName, newObjectKey, presignPut, r2Env, uploadTestEnabled } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { readGuestToken } from "@/lib/support";

export const dynamic = "force-dynamic";

// 申请上传链接。登录用户：先在数据库 media 表登记（数据库函数检查登录、封禁、大小、频率），再签发链接。
// 客服图片：游客（或封禁中的账号，Q28）用客服 Cookie 令牌登记，上传人为空。
// 未登录：只有打开阶段 2 测试开关时可用（不登记）。
// TODO：发布内容时核对 R2 文件头；Turnstile。
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const loggedIn = Boolean(auth?.claims?.sub);
  const guestToken = await readGuestToken();
  if (!loggedIn && !guestToken && !uploadTestEnabled()) return Response.json({ error: "请先登录" }, { status: 401 });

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
  let mediaId: string | null = null;
  if (loggedIn) {
    const { data, error } = await supabase.rpc("register_upload", {
      p_object_key: key,
      p_purpose: purpose,
      p_mime: contentType,
      p_bytes: size,
    });
    if (!error) mediaId = data as string;
    else if (!(purpose === "support" && guestToken && error.message.includes("封禁"))) {
      return Response.json({ error: error.message || "登记失败" }, { status: 400 });
    }
  }
  if (!mediaId && purpose === "support" && guestToken) {
    const { data, error } = await supabase.rpc("guest_register_support_upload", {
      p_token: guestToken,
      p_object_key: key,
      p_mime: contentType,
      p_bytes: size,
    });
    if (error) return Response.json({ error: error.message || "登记失败" }, { status: 400 });
    mediaId = data as string;
  }
  if (!mediaId && !uploadTestEnabled()) return Response.json({ error: "请先登录" }, { status: 401 });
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
    mediaId,
    uploadUrl,
    publicUrl: rule.bucket === "public" && publicBase ? `${publicBase.replace(/\/$/, "")}/${key}` : null,
    expiresIn: 300,
  });
}
