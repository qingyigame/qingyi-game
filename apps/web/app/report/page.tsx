import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { SiteShell } from "@/components/site-shell";
import { ReportForm } from "@/components/report-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "举报 - 青衣游戏" };

const LABEL: Record<string, string> = { post: "帖子", comment: "评论", user: "用户" };

export default async function Report({ searchParams }: { searchParams: Promise<{ type?: string; id?: string; back?: string }> }) {
  const sp = await searchParams;
  if (!sp.type || !LABEL[sp.type] || !sp.id || sp.id.length > 64) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/report?type=${sp.type}&id=${sp.id}`)}`);
  const back = sp.back?.startsWith("/") && !sp.back.startsWith("//") ? sp.back : null;
  return (
    <SiteShell active="/forum">
      <div className="mx-auto max-w-lg rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <h1 className="mb-1 text-lg font-bold">举报{LABEL[sp.type]}</h1>
        <p className="mb-4 text-sm text-slate-500">举报内容只有管理员能看到，被举报人不会知道是谁举报的。</p>
        <ReportForm type={sp.type} id={sp.id} />
        {back && <a href={back} className="mt-4 inline-block text-sm text-slate-500 hover:text-blue-600">← 返回</a>}
      </div>
    </SiteShell>
  );
}
