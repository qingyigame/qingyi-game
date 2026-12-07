import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { listRelations } from "@/lib/social";
import { relationAction } from "@/lib/social-actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";

const TITLE: Record<string, string> = { following: "关注", followers: "粉丝", friends: "好友", blocked: "拉黑名单" };

export default async function RelationsPage({ params, searchParams }: {
  params: Promise<{ code: string; kind: string }>; searchParams: Promise<{ after?: string }>;
}) {
  const { code, kind } = await params;
  const { after } = await searchParams;
  if (!TITLE[kind] || !/^QY[0-9]{6,8}$/.test(code)) notFound();
  const me = await getCurrentUser();
  const mine = me?.profile?.player_code === code;
  if ((kind === "friends" || kind === "blocked") && !mine) notFound();
  const { users, next } = await listRelations(code, kind, after);

  return (
    <SiteShell active={mine ? "/me" : "/forum"}>
      <div className="mx-auto max-w-2xl">
        <a href={`/u/${code}`} className="text-sm text-slate-500 hover:text-blue-600">← 返回主页</a>
        <div className="mb-3 mt-2 flex gap-2">
          {Object.entries(TITLE).filter(([k]) => mine || k === "following" || k === "followers").map(([k, v]) => (
            <a key={k} href={`/u/${code}/${k}`}
              className={`rounded-full px-3 py-1 text-sm ${k === kind ? "bg-blue-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{v}</a>
          ))}
        </div>
        <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
          {users.map((u) => (
            <li key={u.player_code} className="flex items-center gap-3 p-3">
              <a href={`/u/${u.player_code}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar url={u.avatar} n={u.default_avatar} size={40} />
                <div className="min-w-0">
                  <div className="font-medium">{u.nickname}</div>
                  <div className="truncate text-xs text-slate-400">{u.bio || u.player_code}</div>
                </div>
              </a>
              {kind === "blocked" && (
                <form action={relationAction}>
                  <input type="hidden" name="code" value={u.player_code} />
                  <input type="hidden" name="op" value="unblock" />
                  <button className="rounded-lg bg-slate-100 px-3 py-1 text-sm text-slate-700">解除拉黑</button>
                </form>
              )}
            </li>
          ))}
          {!users.length && <li className="p-10 text-center text-sm text-slate-400">还没有{TITLE[kind]}</li>}
        </ul>
        {next && (
          <div className="mt-4 text-center">
            <a href={`/u/${code}/${kind}?after=${encodeURIComponent(next)}`} className="inline-block rounded-full bg-white px-6 py-2 text-sm text-slate-700 ring-1 ring-slate-200">下一页</a>
          </div>
        )}
      </div>
    </SiteShell>
  );
}
