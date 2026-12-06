import { turnstileSiteKey } from "@/lib/turnstile";
import { AuthCard } from "@/components/auth-ui";
import { LoginForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <AuthCard title="登录">
      {sp.verified && <p className="mb-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">邮箱已验证，请登录。</p>}
      <LoginForm next={sp.next ?? "/"} siteKey={turnstileSiteKey()} />
    </AuthCard>
  );
}
