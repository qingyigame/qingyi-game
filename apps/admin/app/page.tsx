import { SITE_NAME } from "@qingyi/shared";

// 阶段 2 占位页：登录、TOTP 和 Cloudflare Access 在后续阶段接入。
export const dynamic = "force-dynamic";

export default function AdminHome() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-6 text-slate-900">
      <div className="text-center">
        <h1 className="text-3xl font-semibold">{SITE_NAME} · 管理后台</h1>
        <p className="mt-3 text-slate-600">后台框架已就绪，登录功能将在后续阶段接入。</p>
      </div>
    </main>
  );
}
