import { redirect } from "next/navigation";
import { turnstileSiteKey } from "@/lib/turnstile";
import { adminStage } from "@/lib/supabase";
import { AuthCard } from "@/components/auth-ui";
import { LoginForm } from "@/components/forms";
import { signOut } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { stage } = await adminStage();
  if (stage === "ok") redirect("/");
  if (stage === "need_mfa") redirect("/mfa");
  return (
    <AuthCard title="登录">
      {stage === "not_admin" ? (
        <div>
          <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">当前登录的账号没有后台权限。</p>
          <form action={signOut}>
            <button className="w-full rounded-lg border border-slate-300 py-2.5 text-slate-700">退出这个账号</button>
          </form>
        </div>
      ) : (
        <>
          {sp.denied && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">这个账号没有后台权限。</p>}
          <LoginForm siteKey={turnstileSiteKey()} />
        </>
      )}
    </AuthCard>
  );
}
