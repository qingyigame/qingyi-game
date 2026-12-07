import { SiteShell } from "@/components/site-shell";

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <SiteShell active="/support">
      <p className="rounded-2xl bg-white py-20 text-center text-slate-400 ring-1 ring-slate-200">联系客服即将开放，敬请期待。</p>
    </SiteShell>
  );
}
