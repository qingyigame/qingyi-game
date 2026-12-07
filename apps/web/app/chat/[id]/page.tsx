import { notFound, redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { briefAvatar, listMessages, type Brief } from "@/lib/chat";
import { dmSettings } from "@/lib/chat-actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";
import { ChatView } from "@/components/chat-view";
import { ChatComposer } from "@/components/chat-composer";
import { Realtime } from "@/components/realtime";

export const dynamic = "force-dynamic";
export const metadata = { title: "私信 - 青衣游戏" };

type Conv = { id: number; other: Brief; is_friend: boolean; blocked: boolean; muted: boolean };

export default async function DmPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ before?: string; error?: string }>;
}) {
  const { id: raw } = await params;
  const sp = await searchParams;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/chat/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_direct_conversation", { p_conversation_id: id });
  const c = (data as Conv[] | null)?.[0];
  if (!c) notFound();
  const { messages, olderThan } = await listMessages("dm", id, Number(sp.before) || undefined);
  if (!sp.before) await supabase.rpc("mark_direct_read", { p_conversation_id: id });
  const disabled = c.blocked ? "你们之间有拉黑，不能私信" : !c.is_friend ? "你们已不是好友，不能私信" : undefined;

  return (
    <SiteShell active="/messages">
      <Realtime events={["dm"]} />
      <div className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-2xl flex-col overflow-hidden rounded-2xl ring-1 ring-slate-200 md:h-[calc(100dvh-7rem)]">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
          <a href="/messages" className="text-slate-400">←</a>
          <a href={`/u/${c.other.player_code}`} className="flex items-center gap-2">
            <Avatar url={briefAvatar(c.other)} n={c.other.default_avatar} size={30} />
            <span className="font-medium">{c.other.nickname}</span>
          </a>
          <form action={dmSettings} className="ml-auto flex gap-3 text-xs text-slate-500">
            <input type="hidden" name="id" value={id} />
            <button name="op" value={c.muted ? "unmute" : "mute"} className="hover:text-blue-600">{c.muted ? "🔕 已免打扰" : "免打扰"}</button>
            <button name="op" value="clear" className="hover:text-red-600">删除会话</button>
          </form>
        </div>
        {sp.error && <p className="bg-red-50 px-4 py-2 text-sm text-red-700">{sp.error}</p>}
        <ChatView kind="dm" id={id} messages={messages} olderHref={olderThan ? `/chat/${id}?before=${olderThan}` : null} />
        <ChatComposer kind="dm" id={id} disabled={disabled} />
      </div>
    </SiteShell>
  );
}
