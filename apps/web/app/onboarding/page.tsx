import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-ui";
import { OnboardingForm } from "@/components/auth-forms";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/onboarding");
  if (user.profile) redirect("/");
  return (
    <AuthCard title="完善资料">
      <OnboardingForm />
    </AuthCard>
  );
}
