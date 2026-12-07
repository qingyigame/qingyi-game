import { SITE_NAME } from "@qingyi/shared";
import { requireAdmin } from "@/lib/supabase";
import { signOut } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const me = await requireAdmin();
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="flex items-center justify-between bg-white px-6 py-3 shadow-sm">
        <span className="font-semibold">{SITE_NAME} · 管理后台</span>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-600">{me.displayName}（{me.email}）</span>
          <form action={signOut}>
            <button className="rounded-lg border border-slate-300 px-3 py-1 hover:bg-slate-50">退出</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-2xl font-semibold">欢迎，{me.displayName}</h1>
        <p className="mt-3 text-slate-600">已通过两步验证。游戏管理、用户管理、举报处理等功能会在后续阶段陆续加入。</p>
      </main>
    </div>
  );
}
