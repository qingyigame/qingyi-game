import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { listRelations } from "@/lib/social";
import { createGroup } from "@/lib/chat-actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";
export const metadata = { title: "创建群聊 - 青衣游戏" };

export default async function NewGroup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/groups/new");
  if (!user.profile) redirect("/onboarding");
  const { users: friends } = await listRelations(user.profile.player_code, "friends");
  return (
    <SiteShell active="/messages">
      <div className="mx-auto max-w-2xl">
        <a href="/messages?view=groups" className="text-sm text-slate-500 hover:text-blue-600">← 返回</a>
        <h1 className="mb-4 mt-2 text-xl font-bold">创建群聊</h1>
        {sp.error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}
        <form action={createGroup} className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <input name="name" required maxLength={20} placeholder="群名称（最多 20 字）" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div>
            <p className="mb-2 text-sm text-slate-600">邀请好友（可以之后再邀请）</p>
            {friends.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {friends.map((f) => (
                  <label key={f.player_code} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
                    <input type="checkbox" name="codes" value={f.player_code} />
                    <Avatar url={f.avatar} n={f.default_avatar} size={24} />
                    <span className="truncate">{f.nickname}</span>
                  </label>
                ))}
              </div>
            ) : <p className="text-sm text-slate-400">你还没有好友，可以先建群，之后再邀请。</p>}
          </div>
          <button className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white">创建</button>
        </form>
      </div>
    </SiteShell>
  );
}
