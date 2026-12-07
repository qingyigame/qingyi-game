import { notFound } from "next/navigation";
import { createClient, getCurrentUser, publicUrl } from "@/lib/supabase/server";
import { relationAction, respondFriendRequest, sendFriendRequest } from "@/lib/social-actions";
import { openDm } from "@/lib/chat-actions";
import { SiteShell } from "@/components/site-shell";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";

type Profile = {
  id: string; player_code: string; nickname: string; avatar_media_id: string | null; default_avatar: number | null;
  bio: string; level: number; follower_count: number; following_count: number; friend_count: number; post_count: number;
  review_count: number; created_at: string; is_deleted: boolean; gender: string | null; birthday: string | null; location: string | null;
};
type Relation = {
  i_follow: boolean; follows_me: boolean; is_friend: boolean; i_blocked: boolean; blocked_me: boolean;
  request_id: number | null; request_from_me: boolean | null;
};

const GENDER: Record<string, string> = { male: "男", female: "女", other: "其他" };
const btn = "rounded-lg px-4 py-1.5 text-sm";

function Op({ code, op, label, cls }: { code: string; op: string; label: string; cls: string }) {
  return (
    <form action={relationAction}>
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="op" value={op} />
      <button className={`${btn} ${cls}`}>{label}</button>
    </form>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_profile", { p_player_code: code });
  const p = (data as Profile[] | null)?.[0];
  return { title: p ? `${p.nickname} - 青衣游戏` : "青衣游戏" };
}

export default async function UserPage({ params, searchParams }: {
  params: Promise<{ code: string }>; searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { code } = await params;
  const sp = await searchParams;
  if (!/^QY[0-9]{6,8}$/.test(code)) notFound();
  const supabase = await createClient();
  const [{ data }, me] = await Promise.all([supabase.rpc("get_profile", { p_player_code: code }), getCurrentUser()]);
  const p = (data as Profile[] | null)?.[0];
  if (!p || p.is_deleted) notFound();
  const isMe = me?.id === p.id;

  let avatar: string | null = null;
  if (p.avatar_media_id) {
    const { data: m } = await supabase.from("media").select("object_key").eq("id", p.avatar_media_id).maybeSingle();
    avatar = m ? publicUrl(m.object_key) : null;
  }
  let rel: Relation | null = null;
  if (me && !isMe) {
    const { data: r } = await supabase.rpc("get_relation", { p_player_code: code });
    rel = (r as Relation[] | null)?.[0] ?? null;
  }

  const info = [
    p.gender && GENDER[p.gender],
    p.birthday && `生日 ${p.birthday.slice(5)}`,
    p.location,
    `${new Date(new Date(p.created_at).getTime() + 8 * 3600_000).toISOString().slice(0, 10)} 加入`,
  ].filter(Boolean);
  const stats = [
    { label: "关注", value: p.following_count, href: `/u/${code}/following` },
    { label: "粉丝", value: p.follower_count, href: `/u/${code}/followers` },
    ...(isMe ? [{ label: "好友", value: p.friend_count, href: `/u/${code}/friends` }] : []),
    { label: "帖子", value: p.post_count, href: null },
  ];

  return (
    <SiteShell active={isMe ? "/me" : "/forum"}>
      <div className="mx-auto max-w-2xl space-y-4">
        {sp.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}
        {sp.ok && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{sp.ok}</p>}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="flex items-center gap-4">
            <Avatar url={avatar} n={p.default_avatar} size={72} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">{p.nickname}</h1>
                <span className="rounded bg-amber-50 px-1.5 text-xs text-amber-600">Lv.{p.level}</span>
                {rel?.is_friend && <span className="rounded bg-green-50 px-1.5 text-xs text-green-700">好友</span>}
                {rel && !rel.is_friend && rel.follows_me && <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">关注了你</span>}
              </div>
              <div className="text-sm text-slate-400">{p.player_code}</div>
              {p.bio && <p className="mt-1 text-sm text-slate-600">{p.bio}</p>}
              <p className="mt-1 text-xs text-slate-400">{info.join(" · ")}</p>
            </div>
          </div>
          <div className="mt-4 flex gap-6">
            {stats.map((s) => {
              const inner = <><div className="text-lg font-semibold">{s.value}</div><div className="text-xs text-slate-500">{s.label}</div></>;
              return s.href ? <a key={s.label} href={s.href} className="text-center hover:text-blue-600">{inner}</a> : <div key={s.label} className="text-center">{inner}</div>;
            })}
          </div>

          {isMe && (
            <div className="mt-4 flex gap-2">
              <a href="/settings" className={`${btn} bg-slate-100 text-slate-700`}>编辑资料</a>
              <a href={`/u/${code}/blocked`} className={`${btn} bg-slate-100 text-slate-700`}>拉黑名单</a>
            </div>
          )}
          {!me && (
            <a href={`/login?next=${encodeURIComponent(`/u/${code}`)}`} className={`mt-4 inline-block ${btn} bg-blue-600 text-white`}>登录后关注</a>
          )}
          {rel && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {rel.i_blocked ? (
                <Op code={code} op="unblock" label="解除拉黑" cls="bg-slate-100 text-slate-700" />
              ) : rel.blocked_me ? (
                <span className="text-sm text-slate-400">对方已把你拉黑</span>
              ) : (
                <>
                  {rel.is_friend && (
                    <form action={openDm}>
                      <input type="hidden" name="code" value={code} />
                      <button className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>发私信</button>
                    </form>
                  )}
                  {rel.is_friend ? (
                    <Op code={code} op="remove_friend" label="解除好友" cls="bg-slate-100 text-slate-700" />
                  ) : rel.i_follow ? (
                    <Op code={code} op="unfollow" label="已关注" cls="bg-slate-100 text-slate-700" />
                  ) : (
                    <Op code={code} op="follow" label={rel.follows_me ? "回关（成为好友）" : "关注"} cls="bg-blue-600 text-white hover:bg-blue-700" />
                  )}
                  {!rel.is_friend && rel.request_id && rel.request_from_me && (
                    <form action={respondFriendRequest} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={rel.request_id} />
                      <input type="hidden" name="op" value="cancel" />
                      <input type="hidden" name="back" value={`/u/${code}`} />
                      <span className="text-sm text-slate-500">已发好友验证</span>
                      <button className="text-sm text-slate-400 hover:text-red-600">撤回</button>
                    </form>
                  )}
                  {!rel.is_friend && rel.request_id && !rel.request_from_me && (
                    <form action={respondFriendRequest} className="flex gap-2">
                      <input type="hidden" name="id" value={rel.request_id} />
                      <input type="hidden" name="back" value={`/u/${code}`} />
                      <button name="op" value="accept" className={`${btn} bg-green-600 text-white`}>接受好友验证</button>
                      <button name="op" value="reject" className={`${btn} bg-slate-100 text-slate-700`}>拒绝</button>
                    </form>
                  )}
                </>
              )}
              <span className="ml-auto flex gap-3 text-sm">
                {!rel.i_blocked && <Op code={code} op="block" label="拉黑" cls="px-0 text-slate-400 hover:text-red-600" />}
                <a href={`/report?type=user&id=${code}&back=${encodeURIComponent(`/u/${code}`)}`} className="py-1.5 text-slate-400 hover:text-red-600">举报</a>
              </span>
            </div>
          )}
          {rel && !rel.is_friend && !rel.request_id && !rel.i_blocked && !rel.blocked_me && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-blue-600">发好友验证</summary>
              <form action={sendFriendRequest} className="mt-2 flex gap-2">
                <input type="hidden" name="code" value={code} />
                <input name="message" maxLength={100} placeholder="验证消息（可不写）" className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                <button className={`${btn} bg-blue-600 text-white`}>发送</button>
              </form>
              <p className="mt-1 text-xs text-slate-400">对方接受后你们会自动互相关注，成为好友。</p>
            </details>
          )}
        </section>
      </div>
    </SiteShell>
  );
}
