import { createClient } from "@/lib/supabase/server";
import { readGuestToken } from "@/lib/support";

export const dynamic = "force-dynamic";

// 游客客服页每几秒查一次有没有新回复（Q42）。只返回数量和最新 id，页面有变化再整体刷新。
export async function GET(request: Request) {
  const token = await readGuestToken();
  if (!token) return Response.json({ last: 0, status: null });
  const after = Number(new URL(request.url).searchParams.get("after")) || 0;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("guest_support_poll", { p_token: token, p_after_id: after });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  const d = data as { status: string | null; agent_online: boolean; messages: { id: number }[] };
  return Response.json(
    { last: d.messages.length ? d.messages[d.messages.length - 1].id : after, status: d.status, agent_online: d.agent_online },
    { headers: { "Cache-Control": "no-store" } },
  );
}
