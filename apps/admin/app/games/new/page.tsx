import { GAME_NAME_MAX, GAME_SLUG_MAX, GAME_SLUG_PATTERN } from "@qingyi/shared";
import { requireAdmin } from "@/lib/supabase";
import { createGame } from "@/lib/game-actions";
import { Notice, Shell } from "@/components/shell";
import { Input, SubmitButton } from "@/components/form-ui";

export const dynamic = "force-dynamic";

export default async function NewGamePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  return (
    <Shell me={me} active="/games">
      <a href="/games" className="text-sm text-slate-500">← 游戏列表</a>
      <h1 className="mt-2 text-2xl font-semibold">新建游戏</h1>
      <form action={createGame} className="mt-6 max-w-lg rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <Notice error={sp.error} />
        <Input label="游戏名" name="name" maxLength={GAME_NAME_MAX} required />
        <Input
          label="网址英文名（选填）"
          name="slug"
          maxLength={GAME_SLUG_MAX}
          pattern={GAME_SLUG_PATTERN}
          placeholder="例如 qingyun-jian（可不填）"
          hint="游戏页面网址的最后一段，例如填 qingyun-jian，玩家看到的网址就是 …/games/qingyun-jian。只能用小写英文、数字和短横线，一般用游戏名拼音。不填会自动生成，之后可以改。"
        />
        <p className="mb-4 text-sm text-slate-500">创建后是草稿，同时会自动建好「游戏名 + 运营组」官方账号。下一步补充图片和资料再上架。</p>
        <SubmitButton>创建草稿</SubmitButton>
      </form>
    </Shell>
  );
}
