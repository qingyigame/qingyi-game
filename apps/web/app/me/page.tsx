import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { signOut } from "@/lib/auth/actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";

// 个人中心（第一版）：头像昵称、设置、退出。动态、签到、商城等随后续阶段加入。
export default async function MePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me");
  if (!user.profile) redirect("/onboarding");
  const p = user.profile;
  return (
    <SiteShell active="/me">
      <div className="flex items-center gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <Avatar url={p.avatar_url} n={p.default_avatar} size={64} />
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold">{p.nickname}</div>
          <div className="text-sm text-slate-400">{p.player_code}</div>
          {p.bio && <div className="mt-1 text-sm text-slate-600">{p.bio}</div>}
        </div>
      </div>
      <div className="mt-4 divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
        <a href={`/u/${p.player_code}`} className="block px-5 py-3 text-sm hover:bg-slate-50">我的主页</a>
        <a href={`/u/${p.player_code}/following`} className="block px-5 py-3 text-sm hover:bg-slate-50">关注 / 粉丝 / 好友</a>
        <a href={`/u/${p.player_code}/blocked`} className="block px-5 py-3 text-sm hover:bg-slate-50">拉黑名单</a>
        <a href="/settings" className="block px-5 py-3 text-sm hover:bg-slate-50">编辑资料、隐私与通知</a>
        <form action={signOut}><button className="w-full px-5 py-3 text-left text-sm text-red-600 hover:bg-slate-50">退出登录</button></form>
      </div>
    </SiteShell>
  );
}
