import { bucketName, presignGet } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { readGuestToken } from "@/lib/support";

export const dynamic = "force-dynamic";

// 客服图片在私有桶：会话主人、对应的游客、或管理员才能看
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data: key } = await supabase.rpc("support_media_key", { p_media_id: id, p_token: await readGuestToken() });
  if (!key) return new Response("Not found", { status: 404 });
  const url = await presignGet(bucketName("private"), key as string, 300);
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=240" } });
}
