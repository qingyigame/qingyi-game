import { createClient } from "@/lib/supabase";
import { mediaEnv } from "@/lib/media";

export const dynamic = "force-dynamic";

// 客服图片（私有桶）：数据库确认是管理员后，由 Worker 直接读出来返回
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data: key } = await supabase.rpc("support_media_key", { p_media_id: id });
  const bucket = mediaEnv().PRIVATE_BUCKET;
  if (!key || !bucket) return new Response("Not found", { status: 404 });
  const obj = await bucket.get(key as string);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, {
    headers: { "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream", "Cache-Control": "private, max-age=300" },
  });
}
