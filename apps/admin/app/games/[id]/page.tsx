import { notFound } from "next/navigation";
import {
  GAME_BANNERS_MAX, GAME_DESCRIPTION_MAX, GAME_NAME_MAX, GAME_SCREENSHOTS_MAX, GAME_SLUG_MAX,
  GAME_SLUG_PATTERN, GAME_STATUS_LABEL, GAME_SUMMARY_MAX, GAME_BUTTON_LABEL, averageRating, type GameButton, type GameStatus,
} from "@qingyi/shared";
import { createClient, requireAdmin } from "@/lib/supabase";
import { publicUrl } from "@/lib/media";
import { formatBeijing, toBeijingInput } from "@/lib/time";
import { setFeatured, setGameStatus, updateGame, updateOfficialAccount } from "@/lib/game-actions";
import { Notice, Shell } from "@/components/shell";
import { Input, SubmitButton, TextArea } from "@/components/form-ui";
import { ImageList, SingleImage, type Img } from "@/components/image-fields";

export const dynamic = "force-dynamic";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function GamePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const gameId = Number(id);
  if (!Number.isInteger(gameId)) notFound();

  const supabase = await createClient();
  const { data: g } = await supabase
    .from("games")
    // 不能用 select("*")：created_by 列没有开放读取权限，会让整条查询失败
    .select("id, slug, name, summary, description, icon_media_id, cover_media_id, banner_media_ids, screenshot_media_ids, developer, publisher, version_info, android_url, ios_url, pc_url, register_url, register_invite_code, player_center_url, status, release_at, rating_sum, rating_count, post_count, updated_at").eq("id", gameId).neq("status", "deleted").maybeSingle();
  if (!g) notFound();

  const [{ data: groups }, { data: gameTags }, { data: official }, { data: featured }, { data: clicks }, { count: noticeCount }] = await Promise.all([
    supabase.from("tag_groups").select("id, name, is_active, tags(id, name, is_active, sort)").order("sort"),
    supabase.from("game_tags").select("tag_id").eq("game_id", gameId),
    supabase.from("official_accounts").select("name, avatar_media_id").eq("game_id", gameId).maybeSingle(),
    supabase.from("game_featured").select("sort, starts_at, ends_at").eq("game_id", gameId).maybeSingle(),
    supabase.rpc("admin_game_click_stats", { p_game_id: gameId }),
    supabase.from("activities").select("id", { count: "exact", head: true }).eq("game_id", gameId).is("deleted_at", null),
  ]);
  const clickOf = new Map(((clicks ?? []) as { button: GameButton; total: number; last_7d: number }[]).map((c) => [c.button, c]));

  const mediaIds = [g.icon_media_id, g.cover_media_id, official?.avatar_media_id, ...g.banner_media_ids, ...g.screenshot_media_ids]
    .filter(Boolean) as string[];
  const { data: media } = mediaIds.length
    ? await supabase.from("media").select("id, object_key").in("id", mediaIds)
    : { data: [] as { id: string; object_key: string }[] };
  const url = new Map((media ?? []).map((m) => [m.id, publicUrl(m.object_key)]));
  const img = (mid: string | null): Img | null => (mid && url.has(mid) ? { id: mid, url: url.get(mid)! } : null);
  const imgs = (list: string[]): Img[] => list.map(img).filter(Boolean) as Img[];
  const selected = new Set((gameTags ?? []).map((t) => t.tag_id));
  const status = g.status as GameStatus;
  const avg = averageRating(g.rating_sum, g.rating_count);

  return (
    <Shell me={me} active="/games">
      <a href="/games" className="text-sm text-slate-500">← 游戏列表</a>
      <div className="mt-2 mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{g.name}</h1>
        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700">{GAME_STATUS_LABEL[status]}</span>
        <span className="text-sm text-slate-500">评分 {avg ?? "—"}（{g.rating_count} 条） · 帖子 {g.post_count}</span>
      </div>
      <Notice ok={sp.ok} error={sp.error} />

      <Card title="上架状态">
        <form action={setGameStatus} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={g.id} />
          {status !== "published" && <SubmitButton name="status" value="published">上架</SubmitButton>}
          {status === "published" && (
            <SubmitButton name="status" value="unpublished" variant="secondary" confirm="下架后玩家仍能打开详情页，但列表和搜索里看不到，也不能评价。确定下架？">
              下架
            </SubmitButton>
          )}
          {status !== "draft" && <SubmitButton name="status" value="draft" variant="secondary">退回草稿</SubmitButton>}
          <SubmitButton name="status" value="deleted" variant="danger" confirm={`确定删除「${g.name}」？删除后前台完全看不到。`}>
            删除
          </SubmitButton>
          <span className="text-sm text-slate-500">上架前需要有图标和封面；上架时间不填就用上架那一刻。</span>
        </form>
      </Card>

      <form action={updateGame}>
        <input type="hidden" name="id" value={g.id} />
        <Card title="基本资料">
          <div className="grid gap-x-6 sm:grid-cols-2">
            <Input label="游戏名" name="name" defaultValue={g.name} maxLength={GAME_NAME_MAX} required />
            <Input label="网址英文名" name="slug" defaultValue={g.slug} maxLength={GAME_SLUG_MAX} pattern={GAME_SLUG_PATTERN} required
              hint={`前台网址：/games/${g.slug}`} />
            <Input label="开发商" name="developer" defaultValue={g.developer} maxLength={60} />
            <Input label="发行商" name="publisher" defaultValue={g.publisher} maxLength={60} />
            <Input label="版本信息" name="version_info" defaultValue={g.version_info} maxLength={100} />
            <Input label="上架时间（北京时间）" name="release_at" type="datetime-local" defaultValue={toBeijingInput(g.release_at)}
              hint="「今日游戏」按这个时间算" />
          </div>
          <Input label={`卡片简介（≤ ${GAME_SUMMARY_MAX} 字）`} name="summary" defaultValue={g.summary} maxLength={GAME_SUMMARY_MAX} />
          <TextArea label="详情介绍" name="description" defaultValue={g.description} maxLength={GAME_DESCRIPTION_MAX} rows={8}
            hint="纯文本，换行会保留" />
        </Card>

        <Card title="图片">
          <div className="mb-6 flex flex-wrap gap-10">
            <SingleImage name="icon_media_id" label="图标" initial={img(g.icon_media_id)} hint="正方形，建议 512×512" />
            <SingleImage name="cover_media_id" label="封面" initial={img(g.cover_media_id)} aspect="aspect-video" hint="横图 16:9，用在列表卡片" />
          </div>
          <div className="mb-6"><ImageList name="banner_media_ids" label="宣传图" initial={imgs(g.banner_media_ids)} max={GAME_BANNERS_MAX} /></div>
          <ImageList name="screenshot_media_ids" label="游戏截图" initial={imgs(g.screenshot_media_ids)} max={GAME_SCREENSHOTS_MAX} />
          <p className="mt-4 text-xs text-slate-500">图片上传后会自动压缩成 WebP；记得点页面底部「保存」。</p>
        </Card>

        <Card title="下载与链接">
          <p className="mb-4 text-sm text-slate-500">对应游戏详情页底部的按钮；不填的按钮不显示。</p>
          <div className="grid gap-x-6 sm:grid-cols-2">
            <Input label="安卓下载" name="android_url" type="url" defaultValue={g.android_url ?? ""} placeholder="https://" />
            <Input label="iOS 下载" name="ios_url" type="url" defaultValue={g.ios_url ?? ""} placeholder="https://" />
            <Input label="PC 下载" name="pc_url" type="url" defaultValue={g.pc_url ?? ""} placeholder="https://" />
            <Input label="注册账号" name="register_url" type="url" defaultValue={g.register_url ?? ""} placeholder="https://" />
            <Input label="注册邀请码（可不填）" name="register_invite_code" defaultValue={g.register_invite_code ?? ""} maxLength={50}
              hint="填了的话，玩家点「注册」会先弹窗提醒填写这个邀请码，并能一键复制" />
            <Input label="玩家中心" name="player_center_url" type="url" defaultValue={g.player_center_url ?? ""} placeholder="https://" />
          </div>
        </Card>

        <Card title="标签">
          {(groups ?? []).map((grp) => {
            const tags = ((grp.tags ?? []) as { id: number; name: string; is_active: boolean; sort: number }[])
              .filter((t) => t.is_active || selected.has(t.id))
              .sort((a, b) => a.sort - b.sort || a.id - b.id);
            return (
              <div key={grp.id} className="mb-4">
                <div className="mb-2 text-sm font-medium text-slate-700">{grp.name}{!grp.is_active && "（已停用）"}</div>
                <div className="flex flex-wrap gap-2">
                  {tags.map((t) => (
                    <label key={t.id} className="flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm has-[:checked]:bg-slate-900 has-[:checked]:text-white">
                      <input type="checkbox" name="tag_ids" value={t.id} defaultChecked={selected.has(t.id)} className="hidden" />
                      {t.name}
                    </label>
                  ))}
                  {!tags.length && <span className="text-sm text-slate-400">这组还没有标签，<a href="/tags" className="underline">去添加</a></span>}
                </div>
              </div>
            );
          })}
        </Card>

        <div className="sticky bottom-0 -mx-6 mb-6 border-t border-slate-200 bg-slate-100/90 px-6 py-3 backdrop-blur">
          <SubmitButton>保存</SubmitButton>
          <span className="ml-3 text-sm text-slate-500">最后修改：{formatBeijing(g.updated_at)}</span>
        </div>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="按钮点击数">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1 font-normal">按钮</th><th className="py-1 text-right font-normal">总数</th><th className="py-1 text-right font-normal">最近 7 天</th></tr>
            </thead>
            <tbody>
              {(Object.keys(GAME_BUTTON_LABEL) as GameButton[]).map((b) => (
                <tr key={b} className="border-t border-slate-100">
                  <td className="py-1.5">{GAME_BUTTON_LABEL[b]}</td>
                  <td className="py-1.5 text-right">{clickOf.get(b)?.total ?? 0}</td>
                  <td className="py-1.5 text-right">{clickOf.get(b)?.last_7d ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">玩家在游戏详情页点底部按钮的次数，不去重。页面访问量在 Cloudflare Web Analytics 里看。</p>
        </Card>

        <Card title="公告">
          <p className="mb-4 text-sm text-slate-500">目前前台不显示（游戏详情页已换回旧版），先在这里保存。共 {noticeCount ?? 0} 条（含隐藏的）。</p>
          <a href={`/games/${g.id}/notices`} className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
            管理公告
          </a>
        </Card>

        <Card title="找游戏「推荐」">
          <form action={setFeatured}>
            <input type="hidden" name="id" value={g.id} />
            {featured ? (
              <p className="mb-4 text-sm text-green-700">正在推荐中</p>
            ) : (
              <p className="mb-4 text-sm text-slate-500">{status === "published" ? "未推荐" : "上架后才能推荐"}</p>
            )}
            <Input label="排序（数字小的在前）" name="sort" type="number" defaultValue={featured?.sort ?? 0} />
            <Input label="开始展示（北京时间，可不填）" name="starts_at" type="datetime-local" defaultValue={toBeijingInput(featured?.starts_at)} />
            <Input label="结束展示（北京时间，可不填）" name="ends_at" type="datetime-local" defaultValue={toBeijingInput(featured?.ends_at)} />
            <div className="flex gap-2">
              <SubmitButton name="featured" value="1">{featured ? "保存推荐" : "设为推荐"}</SubmitButton>
              {featured && <SubmitButton name="featured" value="0" variant="secondary">取消推荐</SubmitButton>}
            </div>
          </form>
        </Card>

        <Card title="官方账号">
          <form action={updateOfficialAccount}>
            <input type="hidden" name="id" value={g.id} />
            <Input label="名字" name="official_name" defaultValue={official?.name ?? ""} maxLength={50} required
              hint="在论坛里以这个名字发官方帖，玩家可以关注" />
            <SingleImage name="official_avatar" label="头像（不改就用游戏图标）" initial={img(official?.avatar_media_id ?? null)} />
            <div className="mt-4"><SubmitButton>保存官方账号</SubmitButton></div>
          </form>
        </Card>
      </div>
    </Shell>
  );
}
