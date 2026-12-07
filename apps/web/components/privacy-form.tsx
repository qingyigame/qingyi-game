import { savePrivacy } from "@/lib/social-actions";

const POLICIES = [
  { key: "everyone", label: "所有人都可以发好友验证" },
  { key: "following_only", label: "只有我关注的人可以发" },
  { key: "nobody", label: "不接收好友验证" },
];

/** 隐私与通知设置（Q2 好友验证三档；三类互动通知开关） */
export function PrivacyForm({ s }: { s: { dm_policy: string; notify_reply: boolean; notify_like: boolean; notify_friend: boolean } }) {
  return (
    <form action={savePrivacy} className="space-y-4 text-sm">
      <fieldset>
        <legend className="mb-2 font-medium text-slate-800">谁可以加我好友</legend>
        {POLICIES.map((p) => (
          <label key={p.key} className="mb-1 flex items-center gap-2">
            <input type="radio" name="dm_policy" value={p.key} defaultChecked={s.dm_policy === p.key} /> {p.label}
          </label>
        ))}
        <p className="text-xs text-slate-400">好友之间始终可以私信。</p>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-medium text-slate-800">提醒我</legend>
        <label className="mb-1 flex items-center gap-2"><input type="checkbox" name="notify_reply" defaultChecked={s.notify_reply} /> 有人回复或 @ 我</label>
        <label className="mb-1 flex items-center gap-2"><input type="checkbox" name="notify_like" defaultChecked={s.notify_like} /> 有人点赞或收藏</label>
        <label className="mb-1 flex items-center gap-2"><input type="checkbox" name="notify_friend" defaultChecked={s.notify_friend} /> 新粉丝和好友验证</label>
      </fieldset>
      <button className="rounded-lg bg-blue-600 px-5 py-2 font-medium text-white hover:bg-blue-700">保存</button>
    </form>
  );
}
