import { SITE_NAME } from "@qingyi/shared";

// 阶段 2 占位首页：用来部署到 Workers 实测 CPU 和体积，正式首页在阶段 3 按设计稿实现。
export const revalidate = 300;

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <div className="text-center">
        <h1 className="text-4xl font-semibold">{SITE_NAME}</h1>
        <p className="mt-3 text-slate-600">网站建设中，敬请期待。</p>
        <p className="mt-1 text-xs text-slate-400">渲染时间：{new Date().toISOString()}</p>
      </div>
    </main>
  );
}
