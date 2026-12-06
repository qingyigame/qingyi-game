import { turnstileSiteKey } from "@/lib/turnstile";
import { AuthCard } from "@/components/auth-ui";
import { RegisterForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return (
    <AuthCard title="注册">
      <RegisterForm siteKey={turnstileSiteKey()} />
    </AuthCard>
  );
}
