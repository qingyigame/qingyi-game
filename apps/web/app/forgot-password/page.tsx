import { turnstileSiteKey } from "@/lib/turnstile";
import { AuthCard } from "@/components/auth-ui";
import { ForgotForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <AuthCard title="忘记密码">
      {expired && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">链接已失效，请重新申请。</p>}
      <ForgotForm siteKey={turnstileSiteKey()} />
    </AuthCard>
  );
}
