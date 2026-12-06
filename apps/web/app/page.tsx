import { SITE_NAME } from "@qingyi/shared";
import { Avatar } from "@/components/avatar";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { signOut } from "@/lib/auth/actions";

// 阶段 3 临时首页：只用来验证注册登录，正式首页按设计稿另做。
export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  const user = await getCurrentUser();
  if (user && !user.profile) redirect("/onboarding");
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <div className="text-center">
        <h1 className="text-4xl font-semibold">{SITE_NAME}</h1>
        <p className="mt-3 text-slate-600">网站建设中，敬请期待。</p>
        {reset && <p className="mt-3 text-sm text-green-700">新密码已保存。</p>}
        <div className="mt-8">
          {user?.profile ? (
            <div className="flex items-center justify-center gap-3">
              <Avatar url={user.profile.avatar_url} n={user.profile.default_avatar} />
              <span>
                {user.profile.nickname} <span className="text-sm text-slate-400">{user.profile.player_code}</span>
              </span>
              <a href="/settings" className="ml-2 text-sm text-blue-600">设置</a>
              <form action={signOut}>
                <button className="ml-2 text-sm text-slate-500 underline">退出</button>
              </form>
            </div>
          ) : (
            <div className="flex justify-center gap-4">
              <a href="/login" className="rounded-lg bg-blue-600 px-5 py-2 text-white">登录</a>
              <a href="/register" className="rounded-lg border border-slate-300 px-5 py-2">注册</a>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
