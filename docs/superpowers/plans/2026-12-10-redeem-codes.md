# 兑换码标签页 开发计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 游戏详情页加「兑换码」标签页，只列这款游戏当前可用的码，每个码可一键复制；码由站长在后台「兑换码」页录入。

**Architecture:** 新表 `redeem_codes`，前台读取靠 RLS（只放行上架、未删、未过期、游戏已上架的码），后台写入走两个需要两步验证的数据库函数。前台在现有 `/games/[slug]` 的 `TABS` 里加 `codes`；复制按钮是一个小客户端组件，写法照 `copy-link.tsx`。后台新页 `/codes`，写法照 `apps/admin/app/games/[id]/notices/`。

**Tech Stack:** Next.js App Router（vinext）、Supabase（PostgreSQL + RLS）、Tailwind 4。

**Spec:** [docs/superpowers/specs/2026-12-10-redeem-codes-design.md](../specs/2026-12-10-redeem-codes-design.md)

## Global Constraints

- 改数据库只能写迁移文件：`supabase/migrations/20261210000100_redeem_codes.sql`。
- 兑换码必填，最多 100 字，保存时去掉首尾空格；奖励说明选填，最多 100 字；有效期选填（不填 = 长期有效）。
- 同一款游戏下，未删除的码不能重复。
- 删除 = 写 `deleted_at`，不真删。
- 前台任何人（不登录也行）只能看到：已上架、未删除、未过期、所属游戏 `status = 'published'` 的码。
- 时间按北京时间输入和显示（后台用 `apps/admin/lib/time.ts`）。
- 不改论坛、不改全站导航、不统计复制次数。
- 页面文字用中文。提交前先问站长；走新分支 `feat/redeem-codes` + PR。

## Review Focus

1. **刚过期的码**：有效期一到就从前台消失 —— Task 1 测试「过期的码游客看不到」。
2. **游戏下架**：它的码前台全部看不到 —— Task 1 测试「游戏下架后码看不到」。
3. **同一游戏重复录入同一个码**：报中文错误，不同游戏可以用同一个码 —— Task 1 测试。
4. **码前后带空格、超长**：空格去掉，超过 100 字报错 —— Task 1 测试。
5. **浏览器不允许一键复制**（微信内置浏览器、非 https）：自动选中码文字并提示「请长按复制」 —— Task 2 Step 4 手动检查。

---

### Task 1: 数据库：`redeem_codes` 表、读取规则、后台函数、测试

**Files:**
- Create: `supabase/migrations/20261210000100_redeem_codes.sql`
- Create: `supabase/tests/redeem_codes_test.sql`

**Interfaces:**
- Produces:
  - 表 `public.redeem_codes (id bigint identity pk, game_id bigint not null references games, code text not null, reward text not null default '', expires_at timestamptz, is_visible boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid references admin_users(user_id), deleted_at timestamptz)`
  - 前台可读列：`id, game_id, code, reward, expires_at, is_visible, created_at`
  - `public.admin_save_redeem_code(p_id bigint, p_data jsonb) returns bigint`：`p_id` 为 null 时新建；`p_data` 字段 `game_id, code, reward, expires_at, is_visible`，修改时整条覆盖
  - `public.admin_delete_redeem_code(p_id bigint) returns void`

- [ ] **Step 1: 写失败的测试 `redeem_codes_test.sql`**

开头照 `supabase/tests/game_landing_test.sql`（`t.fails` / `t.ok` / `t.login` / `t.v`）；新建玩家 `…c3`；管理员 aal2 建游戏 `codes-pub`（填图标封面、上架）和 `codes-other`（上架）。断言：

```sql
-- 管理员录入
insert into t.ids values ('c1', public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('g'), 'code', '  QINGYI2026 ', 'reward', '钻石 ×100', 'is_visible', true))::text);
select t.ok((select code = 'QINGYI2026' from public.redeem_codes where id = t.v('c1')::bigint), '码去掉首尾空格');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"QINGYI2026","is_visible":true}')$$, t.v('g')), '同一游戏不能重复');
select public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('o'), 'code', 'QINGYI2026', 'is_visible', true)); -- 不同游戏可以
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"%s"}')$$, t.v('g'), repeat('a', 101)), '码超过 100 字');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"  "}')$$, t.v('g')), '码不能为空');
insert into t.ids values ('c_old', public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('g'), 'code', 'OLD', 'is_visible', true, 'expires_at', '2020-01-01T00:00:00Z'))::text);
insert into t.ids values ('c_off', public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('g'), 'code', 'HIDDEN', 'is_visible', false))::text);
insert into t.ids values ('c_del', public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('g'), 'code', 'GONE', 'is_visible', true))::text);
select public.admin_delete_redeem_code(t.v('c_del')::bigint);
select public.admin_save_redeem_code(null, jsonb_build_object('game_id', t.v('g'), 'code', 'GONE', 'is_visible', true)); -- 删掉的码可以重新录
-- 游客
select set_config('request.jwt.claims', '', false); set role anon;
select t.ok((select array_agg(code order by code) = array['GONE', 'QINGYI2026'] from public.redeem_codes where game_id = t.v('g')::bigint),
  '游客只看到上架、未删、未过期的码');
select t.fails($$insert into public.redeem_codes (game_id, code) values (1, 'x')$$, '游客不能直接写');
select t.fails($$select created_by from public.redeem_codes$$, '游客不能看录入人');
select t.fails(format($$select public.admin_save_redeem_code(null, '{"game_id":%s,"code":"X"}')$$, t.v('g')), '游客不能录码');
-- 玩家、管理员 aal1 都不能录
-- （t.login c3 → fails；t.login …0f aal1 → fails）
-- 游戏下架后码看不到
-- （管理员 aal2 admin_set_game_status(g, 'unpublished') → 游客 count(*) = 0 where game_id = g）
-- 管理员能看到全部（含隐藏、过期、已删除）
```

结尾 `reset role; drop schema t cascade; \echo 兑换码测试全部通过`。

- [ ] **Step 2: 写迁移**

1. 建表（4.1 的字段；`check (char_length(code) between 1 and 100)`、`check (char_length(reward) <= 100)`）；`create unique index redeem_codes_game_code on public.redeem_codes (game_id, code) where deleted_at is null;`；索引 `(game_id, expires_at) where deleted_at is null`。
2. `enable row level security`；`revoke all … from anon, authenticated`；`grant select (id, game_id, code, reward, expires_at, is_visible, created_at, updated_at, deleted_at) … to anon, authenticated`。
3. 读取策略：`using ((is_visible and deleted_at is null and (expires_at is null or expires_at > now()) and exists (select 1 from public.games g where g.id = game_id and g.status = 'published')) or private.is_admin())`。
4. `admin_save_redeem_code`：`security definer set search_path = ''`，`private.require_admin()`；`code` 用 `btrim`；游戏不存在或已删除报「游戏不存在」；`unique_violation` 转成「这款游戏已经有这个兑换码了」（errcode `23505`）；`check_violation` 转成「兑换码资料不符合要求：%」；修改不到时报「兑换码不存在」（`P0002`）；记 `private.log_admin_action('redeem_code.save', 'redeem_code', id, {code})`。
5. `admin_delete_redeem_code`：写 `deleted_at = now(), is_visible = false`；记日志 `redeem_code.delete`。
6. 两个函数 `revoke … from public, anon; grant execute … to authenticated`。

- [ ] **Step 3: 推到 GitHub 后看 CI 的 db-test**（本机没有 PostgreSQL；Task 4 开 PR 时一起看）

---

### Task 2: 前台：游戏详情页「兑换码」标签页

**Files:**
- Create: `apps/web/components/copy-code.tsx`
- Modify: `apps/web/app/games/[slug]/page.tsx`

**Interfaces:**
- Consumes: Task 1 表 `redeem_codes` 的可读列
- Produces: `export function CopyCode({ code }: { code: string })`（`"use client"`）

- [ ] **Step 1: `CopyCode`**

渲染码本身（`font-mono text-base font-semibold select-all`）和一个「复制」按钮。点按钮：`navigator.clipboard.writeText(code)`，成功后按钮显示「已复制 ✓」2 秒；失败（`clipboard` 不存在或报错）时用 `getSelection().selectAllChildren(码的元素)` 选中码，按钮旁显示「请长按复制」。

- [ ] **Step 2: 加标签页**

- `tab` 判断加上 `"codes"`。
- 码的查询和现有查询并行：`supabase.from("redeem_codes").select("id, code, reward, expires_at").eq("game_id", g.id).order("expires_at", { ascending: true, nullsFirst: false }).order("id", { ascending: false })`（RLS 已经过滤；每次都查，标签要显示数量）。
- `TABS` 最后加 `{ key: "codes", label: \`兑换码${codes.length ? \` ${codes.length}\` : ""}\` }`。
- `tab === "codes"`：白底卡片列表（样式同评价列表 `divide-y rounded-2xl bg-white ring-1 ring-slate-200`），每行：`CopyCode`、奖励说明、「有效期至 YYYY-MM-DD HH:mm」（北京时间，写法同页面里的 `fmtDate` 加上时分）或「长期有效」。空列表显示「暂时没有可用的兑换码」。

- [ ] **Step 3: 类型检查和构建**

Run: `pnpm --filter web typecheck`、`pnpm --filter web build` → 无错误

- [ ] **Step 4: 浏览器检查**（迁移上线后，Task 4）

有码、无码、过期码、下架游戏、手机尺寸、点复制后粘贴到搜索框核对内容（无多余空格）；在不允许剪贴板的环境（`http://` 局域网地址或把 `navigator.clipboard` 设为 undefined）点复制 → 码被选中并提示「请长按复制」。

---

### Task 3: 后台「兑换码」页

**Files:**
- Create: `apps/admin/app/codes/page.tsx`
- Create: `apps/admin/lib/code-actions.ts`（`"use server"`）
- Modify: `apps/admin/components/shell.tsx`（导航在「游戏」后面加 `{ href: "/codes", label: "兑换码" }`）

**Interfaces:**
- Consumes: Task 1 `admin_save_redeem_code`、`admin_delete_redeem_code`
- Produces:
  ```ts
  export async function saveCode(form: FormData): Promise<void>;   // 字段：id(可空), game_id, code, reward, expires_at, is_visible
  export async function deleteCode(form: FormData): Promise<void>; // 字段：id
  ```

- [ ] **Step 1: `code-actions.ts`**

写法照 `apps/admin/lib/notice-actions.ts`：`expires_at` 用 `fromBeijingInput(...) ?? ""`，`is_visible: form.get("is_visible") === "1"`；成功或失败都 `redirect("/codes?ok=…")` / `?error=…`。

- [ ] **Step 2: `/codes` 页面**

- `requireAdmin()`；并行读：全部未删除的码（`select("id, game_id, code, reward, expires_at, is_visible, created_at").is("deleted_at", null).order("game_id").order("created_at", { ascending: false })`）和游戏列表（`select("id, name, status").neq("status", "deleted").order("name")`）。
- 列表每行：游戏名、码、奖励、有效期（`formatBeijing`，空则「长期有效」）、状态（已下架 / 已过期 / 上架中；游戏没上架时加「游戏未上架」）、「编辑」(`?edit=<id>`)、「删除」（`SubmitButton variant="danger" confirm`）。
- 下方表单（`key={editing?.id ?? "new"}`）：游戏 `<select>`（必选）、码（`maxLength={100} required`）、奖励说明（`maxLength={100}`）、有效期至（`datetime-local`，北京时间，可不填）、「在前台显示」勾选（新建默认勾上）。

- [ ] **Step 3: 类型检查和构建**

Run: `pnpm --filter admin typecheck`、`pnpm --filter admin build` → 无错误

---

### Task 4: 收尾、PR、上线

**Files:**
- Modify: `CHANGELOG.md`（「未发布」下加一条）

- [ ] **Step 1: 全部检查**：`pnpm test`、`pnpm typecheck`、`pnpm build` → 通过
- [ ] **Step 2: 提交（先问站长）、推送、开 PR，看 CI 两项（build、db-test）都通过**
- [ ] **Step 3: 站长确认后合并；推迁移 `npx supabase db push --remote`（需站长再次确认）；`pnpm deploy:web`、`pnpm deploy:admin`**
- [ ] **Step 4: 线上做 Task 2 Step 4 的浏览器检查；后台录一个码、编辑、下架、删除，前台对应变化**
