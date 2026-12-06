import { redirect } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { AvatarPicker, ProfileForm } from "@/components/settings-forms";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (!user.profile) redirect("/onboarding");
  const p = user.profile;
  const changed = p.nickname_changed_at ? new Date(p.nickname_changed_at) : null;
  const next = changed ? new Date(changed.getTime() + 30 * 86400_000) : null;
  const nextChange = next && next > new Date() ? next.toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" }) : null;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-lg">
        <a href="/" className="text-sm text-blue-600">← 返回首页</a>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">个人资料</h1>
        <section className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
          <div className="mb-4 flex items-center gap-4">
            <Avatar url={p.avatar_url} n={p.default_avatar} size={64} />
            <div>
              <p className="font-medium">{p.nickname}</p>
              <p className="text-sm text-slate-500">玩家编号 {p.player_code}</p>
            </div>
          </div>
          <AvatarPicker />
        </section>
        <section className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
          <ProfileForm nickname={p.nickname} bio={p.bio} nextChange={nextChange} />
        </section>
      </div>
    </main>
  );
}
