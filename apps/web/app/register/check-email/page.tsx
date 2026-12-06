import { AuthCard } from "@/components/auth-ui";

export const dynamic = "force-dynamic";

export default async function CheckEmail({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <AuthCard title="请查收验证邮件">
      <p className="text-slate-700">
        我们已向 <b>{email ?? "你的邮箱"}</b> 发送了验证邮件。点击邮件里的链接完成验证，然后设置昵称和头像。
      </p>
      <p className="mt-3 text-sm text-slate-500">没收到？看看垃圾邮件文件夹。请在同一个浏览器里打开链接。</p>
    </AuthCard>
  );
}
