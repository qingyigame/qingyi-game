import { redirect } from "next/navigation";
import { adminStage, createClient } from "@/lib/supabase";
import { signOut } from "@/lib/actions";
import { AuthCard } from "@/components/auth-ui";
import { EnrollForm, VerifyForm } from "@/components/forms";

export const dynamic = "force-dynamic";

export default async function MfaPage() {
  const { stage, email } = await adminStage();
  if (stage === "anon") redirect("/login");
  if (stage === "not_admin") redirect("/login?denied=1");
  if (stage === "ok") redirect("/");

  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const enrolled = (data?.totp.length ?? 0) > 0;

  return (
    <AuthCard title={enrolled ? "两步验证" : "绑定两步验证"}>
      <p className="mb-4 text-sm text-slate-500">{email}</p>
      {enrolled ? <VerifyForm /> : <EnrollForm />}
      <form action={signOut} className="mt-4 text-center">
        <button className="text-sm text-slate-500 hover:text-slate-700">换个账号</button>
      </form>
    </AuthCard>
  );
}
