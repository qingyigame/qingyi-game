import { parseClick } from "@qingyi/shared";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// 游戏专属页按钮点击记录（浏览器用 sendBeacon 发来）。只记次数，不记 IP 和用户。
export async function POST(request: Request) {
  const click = parseClick(await request.text());
  if (!click) return new Response(null, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_game_click", {
    p_game_id: click.game_id,
    p_button: click.button,
    p_device: click.device,
  });
  if (error) {
    console.error(JSON.stringify({ event: "record_game_click_failed", message: error.message }));
    return new Response(null, { status: 400 });
  }
  return new Response(null, { status: 204 });
}
