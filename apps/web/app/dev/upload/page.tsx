import { notFound } from "next/navigation";
import { uploadTestEnabled } from "@/lib/r2";
import UploadTester from "./upload-tester";

// 阶段 2 图片上传测试页，只在 UPLOAD_TEST_ENABLED=1 时可见。
export const dynamic = "force-dynamic";

export default function UploadTestPage() {
  if (!uploadTestEnabled()) notFound();
  return (
    <main className="mx-auto max-w-xl px-6 py-10 text-slate-900">
      <h1 className="text-2xl font-semibold">图片上传测试</h1>
      <p className="mt-2 text-sm text-slate-600">选一张图片，浏览器会先压缩成 WebP，再直接上传到 R2。</p>
      <UploadTester />
    </main>
  );
}
