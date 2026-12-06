import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-ui";
import { ResetForm } from "@/components/auth-forms";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ResetPage() {
  if (!(await getCurrentUser())) redirect("/forgot-password?expired=1");
  return (
    <AuthCard title="设置新密码">
      <ResetForm />
    </AuthCard>
  );
}
