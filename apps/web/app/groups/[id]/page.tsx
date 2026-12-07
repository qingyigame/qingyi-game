import { notFound, redirect } from "next/navigation";
import { createClient, getCurrentUser, publicUrl } from "@/lib/supabase/server";
import { listMessages } from "@/lib/chat";
import { SiteShell } from "@/components/site-shell";
import { ChatView } from "@/components/chat-view";
import { ChatComposer } from "@/components/chat-composer";
import { Realtime } from "@/components/realtime";

export const dynamic = "force-dynamic";
export const metadata = { title: "群聊 - 青衣游戏" };

type Group = { id: number; name: string; avatar_key: string | null; member_count: number; my_role: string; muted: boolean };

export default async function GroupPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ before?: string; error?: string }>;
}) {
  const { id: raw } = await params;
  const sp = await searchParams;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/groups/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_group", { p_group_id: id });
  const g = (data as Group[] | null)?.[0];
  if (!g) notFound();
  const { messages, olderThan } = await listMessages("group", id, Number(sp.before) || undefined);
  if (!sp.before) await supabase.rpc("mark_group_read", { p_group_id: id });

  return (
    <SiteShell active="/messages">
      <Realtime events={["group"]} />
      <div className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-2xl flex-col overflow-hidden rounded-2xl ring-1 ring-slate-200 md:h-[calc(100dvh-7rem)]">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
          <a href="/messages?view=groups" className="text-slate-400">←</a>
          {g.avatar_key ? <img src={publicUrl(g.avatar_key)} alt="" className="h-8 w-8 rounded-lg object-cover" />
            : <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-sm text-blue-700">{g.name.slice(0, 1)}</span>}
          <span className="font-medium">{g.name}</span>
          <span className="text-xs text-slate-400">（{g.member_count}）{g.muted && " 🔕"}</span>
          <a href={`/groups/${id}/settings`} className="ml-auto text-sm text-slate-500 hover:text-blue-600">⚙ 群设置</a>
        </div>
        {sp.error && <p className="bg-red-50 px-4 py-2 text-sm text-red-700">{sp.error}</p>}
        <ChatView kind="group" id={id} messages={messages} olderHref={olderThan ? `/groups/${id}?before=${olderThan}` : null} />
        <ChatComposer kind="group" id={id} />
      </div>
    </SiteShell>
  );
}
