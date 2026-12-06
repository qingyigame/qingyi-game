import { AuthCard } from "@/components/auth-ui";
import { RegisterForm } from "@/components/auth-forms";

export default function RegisterPage() {
  return (
    <AuthCard title="注册">
      <RegisterForm />
    </AuthCard>
  );
}
