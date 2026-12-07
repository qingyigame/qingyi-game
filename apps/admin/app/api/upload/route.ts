import { UPLOAD_RULES, sniffImageType } from "@qingyi/shared";
import { createClient } from "@/lib/supabase";
import { mediaEnv, publicUrl } from "@/lib/media";

export const dynamic = "force-dynamic";

const EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" };

// 后台上传游戏图片：浏览器把压缩好的图片发到这里，Worker 检查后直接写进 R2 公开桶。
// 权限由数据库函数 register_upload 把关（必须是完成两步验证的管理员）。
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub || auth.claims.aal !== "aal2") return Response.json({ error: "请先登录后台" }, { status: 401 });

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
  } catch {
    /* 下面统一报错 */
  }
  if (!file) return Response.json({ error: "没有收到图片" }, { status: 400 });
  if (file.size > UPLOAD_RULES.game.maxBytes) return Response.json({ error: "图片不能超过 10 MB" }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImageType(bytes.subarray(0, 16));
  if (!mime) return Response.json({ error: "只支持 WebP、JPEG、PNG、GIF 图片" }, { status: 400 });

  const now = new Date();
  const key = `game/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID().replaceAll("-", "")}.${EXT[mime]}`;
  const { data: mediaId, error } = await supabase.rpc("register_upload", {
    p_object_key: key,
    p_purpose: "game",
    p_mime: mime,
    p_bytes: bytes.byteLength,
  });
  if (error) return Response.json({ error: error.message || "登记失败" }, { status: 400 });

  const bucket = mediaEnv().PUBLIC_BUCKET;
  if (!bucket) return Response.json({ error: "图片存储未配置" }, { status: 503 });
  await bucket.put(key, bytes, { httpMetadata: { contentType: mime, cacheControl: "public, max-age=31536000, immutable" } });
  return Response.json({ mediaId, url: publicUrl(key) });
}
