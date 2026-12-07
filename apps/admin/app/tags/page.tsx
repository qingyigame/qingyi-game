import { createClient, requireAdmin } from "@/lib/supabase";
import { saveTag, saveTagGroup } from "@/lib/game-actions";
import { Notice, Shell } from "@/components/shell";
import { SubmitButton } from "@/components/form-ui";

export const dynamic = "force-dynamic";

type Tag = { id: number; name: string; sort: number; is_active: boolean };

const small = "rounded-lg border border-slate-300 px-2 py-1 text-sm";

export default async function TagsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: groups } = await supabase
    .from("tag_groups")
    .select("id, name, sort, is_active, tags(id, name, sort, is_active)")
    .order("sort")
    .order("id");

  return (
    <Shell me={me} active="/tags">
      <h1 className="mb-2 text-2xl font-semibold">标签</h1>
      <p className="mb-4 text-sm text-slate-500">玩家在「找游戏」里按标签组合筛选。标签不能删除，不用的点「停用」即可（已挂在游戏上的不受影响）。</p>
      <Notice ok={sp.ok} error={sp.error} />

      {(groups ?? []).map((grp) => {
        const tags = ((grp.tags ?? []) as Tag[]).sort((a, b) => a.sort - b.sort || a.id - b.id);
        return (
          <section key={grp.id} className="mb-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <form action={saveTagGroup} className="mb-4 flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={grp.id} />
              <input name="name" defaultValue={grp.name} maxLength={20} required className={`${small} text-base font-semibold`} />
              <label className="text-sm text-slate-500">排序 <input name="sort" type="number" defaultValue={grp.sort} className={`${small} w-20`} /></label>
              <input type="hidden" name="is_active" value={grp.is_active ? "1" : "0"} />
              <SubmitButton variant="secondary">保存</SubmitButton>
              <button name="set_active" value={grp.is_active ? "0" : "1"} className="text-sm text-slate-500 hover:text-slate-800">
                {grp.is_active ? "停用这组" : "重新启用"}
              </button>
              {!grp.is_active && <span className="text-sm text-amber-600">已停用</span>}
            </form>

            <div className="flex flex-wrap gap-3">
              {tags.map((t) => (
                <form key={t.id} action={saveTag} className={`flex items-center gap-1 rounded-lg p-1 ring-1 ${t.is_active ? "ring-slate-200" : "bg-slate-50 ring-slate-200 opacity-60"}`}>
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="group_id" value={grp.id} />
                  <input name="name" defaultValue={t.name} maxLength={20} required className={`${small} w-24`} />
                  <input name="sort" type="number" defaultValue={t.sort} title="排序" className={`${small} w-14`} />
                  <input type="hidden" name="is_active" value={t.is_active ? "1" : "0"} />
                  <button className="px-1 text-xs text-slate-600 hover:text-slate-900">保存</button>
                  <button name="set_active" value={t.is_active ? "0" : "1"} className="px-1 text-xs text-slate-500 hover:text-slate-900">
                    {t.is_active ? "停用" : "启用"}
                  </button>
                </form>
              ))}
            </div>

            <form action={saveTag} className="mt-4 flex items-center gap-2">
              <input type="hidden" name="group_id" value={grp.id} />
              <input name="name" placeholder={`给「${grp.name}」加标签`} maxLength={20} required className={`${small} w-48`} />
              <input name="sort" type="number" placeholder="排序" className={`${small} w-20`} />
              <SubmitButton>添加</SubmitButton>
            </form>
          </section>
        );
      })}

      <form action={saveTagGroup} className="flex items-center gap-2 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <input name="name" placeholder="新标签组名字，例如「画风」" maxLength={20} required className={`${small} w-64`} />
        <input name="sort" type="number" placeholder="排序" className={`${small} w-20`} />
        <SubmitButton>新增标签组</SubmitButton>
      </form>
    </Shell>
  );
}
