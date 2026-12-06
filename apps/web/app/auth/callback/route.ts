import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// 验证邮件 / 重置密码邮件里的链接最终跳到这里，用一次性 code 换登录状态。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextRaw = url.searchParams.get("next") ?? "/";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  // 常见原因：在另一个浏览器打开了邮件链接。邮箱其实已经验证，只需要重新登录。
  const target = next === "/reset-password" ? "/forgot-password?expired=1" : "/login?verified=1";
  return NextResponse.redirect(new URL(target, url.origin));
}
