import { bucketName, presignGet } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// 聊天图片在私有桶：数据库确认当前用户能看这条消息后，跳转到 5 分钟有效的读取链接
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data: key } = await supabase.rpc("chat_media_key", { p_media_id: id });
  if (!key) return new Response("Not found", { status: 404 });
  const url = await presignGet(bucketName("private"), key as string, 300);
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=240" } });
}
