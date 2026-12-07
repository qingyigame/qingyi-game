# 游戏专属页 开发计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `/games/[slug]` 改成一屏的游戏专属页（全屏封面、下载按钮、公告轮播和抽屉），记录每个按钮的点击数，后台能管公告、填 PC 链接、看点击数。

**Architecture:** 一个迁移文件加 `games.pc_url`、点击记录表 `game_link_clicks` 和两个数据库函数。前台的专属页是服务端渲染页面，只有「公告轮播 + 抽屉」和「带点击记录的按钮」两个客户端组件；点击通过 `navigator.sendBeacon` 发到 `/api/games/click`，再调数据库函数写入。按钮排序是 `@qingyi/shared` 里的纯函数，用 Node 自带的测试运行器测。

**Tech Stack:** Next.js App Router（vinext 构建）、Cloudflare Workers、Supabase（PostgreSQL + RLS）、Tailwind 4、`node --test`。

**Spec:** [docs/superpowers/specs/2026-12-07-game-landing-page-design.md](../specs/2026-12-07-game-landing-page-design.md)

## Global Constraints

- 改数据库只能写迁移文件；新迁移文件名 `supabase/migrations/20261207001100_game_landing.sql`。
- 不改 PRD（Q1–Q53）、数据库设计（D1–D8）里已确认的规则；评分、评价、论坛的数据和代码不删，专属页只是不再显示。
- 链接字段规则：`^https?://` 开头，最多 500 字（和 `android_url` 一样）。
- 按钮键名固定为 5 个：`android`、`ios`、`pc`、`register`、`player_center`；设备固定为 `mobile`、`desktop`。
- 点击记录不记 IP、不记用户、不去重；只有后台能读，前台只能通过数据库函数写，且只接受已上架（`published`）的游戏。
- 所有外链按钮 `target="_blank" rel="noopener noreferrer"`。
- 后台填了链接的按钮才显示；已下架游戏不显示下载和注册按钮，换成一行「这款游戏已下架」。
- 公告正文存在 `activities.body` 里，格式 `{"text": "…"}`，用纯文字显示并保留换行；标题最多 40 字。
- 主站首页活动轮播只显示 `game_id is null` 的活动。
- 页面文字用中文；时间按北京时间显示。
- 用户界面上不出现评分、评价、论坛、游戏介绍、截图、公告分类标签、二维码、背景视频。
- 提交前先问站长（站长选择在 `main` 上改，但仓库规则是每个功能一个分支和 PR）。

## Review Focus

1. **有人刷点击接口**：`/api/games/click` 不需要登录，谁都能反复调用。试运营接受（设计文档定了不去重），但接口必须拒绝非法的游戏 id、按钮名、设备名，且请求体过大时直接返回 400 —— Task 1 的测试和 Task 3 的接口校验覆盖。
2. **游戏一个下载链接都没有**：下载组整个不显示，不能出现空的按钮行 —— Task 2 的 `orderDownloads` 测试覆盖「全空返回空数组」。
3. **玩家设备对应的链接没填**（例如安卓手机，但只填了 iOS 和 PC）：应按 安卓、iOS、PC 顺序排，第一个最亮 —— Task 2 测试覆盖。
4. **公告正文不是 `{"text": …}`**（旧数据、空对象）：抽屉里显示空正文，不报错 —— Task 4 的 `noticeText` 测试覆盖。
5. **公告标题或正文里有 HTML / 脚本**：必须按纯文字显示 —— Task 4 用 React 文本节点渲染，禁止 `dangerouslySetInnerHTML`，在 Task 4 Step 5 的手动检查里确认。

---

### Task 1: 数据库迁移和权限测试

**Files:**
- Create: `supabase/migrations/20261207001100_game_landing.sql`
- Create: `supabase/tests/game_landing_test.sql`

**Interfaces:**
- Produces:
  - 列 `public.games.pc_url text`（前台、后台都能读）
  - 表 `public.game_link_clicks (id bigint identity pk, game_id bigint not null references games, button text, device text, created_at timestamptz not null default now())`
  - `public.record_game_click(p_game_id bigint, p_button text, p_device text) returns void`（anon、authenticated 可执行）
  - `public.admin_game_click_stats(p_game_id bigint) returns table (button text, total bigint, last_7d bigint)`（需管理员 + 两步验证）
  - `admin_create_game` / `admin_update_game` 的 `p_data` 接受 `pc_url`

- [ ] **Step 1: 写失败的测试 `supabase/tests/game_landing_test.sql`**

照 `batch2_games_test.sql` 开头的写法建 `t` schema 和 `t.fails` / `t.ok` / `t.login`；管理员用第 1 批的 `…0f`，玩家用 `…0c`（第 2 批测试建的，已有资料）。准备：管理员 aal2 用 `register_upload` 建图标和封面（路径用 `game/2026/12/landing-icon.webp` 等，不和第 2 批重名），建两款游戏：`landing-pub`（填齐图标、封面、上架）和 `landing-draft`（草稿）。断言：

```sql
-- pc_url
select t.fails(format($$select public.admin_update_game(%s, '{"pc_url":"ftp://x"}')$$, <pub id>), 'PC 链接必须 http(s)');
select public.admin_update_game(<pub id>, '{"pc_url":"https://example.com/pc"}');
-- 游客能读到 pc_url
select set_config('request.jwt.claims', '', false); set role anon;
select t.ok((select pc_url = 'https://example.com/pc' from public.games where slug = 'landing-pub'), '游客能读 PC 链接');

-- 记录点击（游客）
select public.record_game_click(<pub id>, 'android', 'mobile');
select public.record_game_click(<pub id>, 'pc', 'desktop');
select t.fails(format($$select public.record_game_click(%s, 'android', 'mobile')$$, <draft id>), '草稿游戏不能记点击');
select t.fails(format($$select public.record_game_click(%s, 'qq', 'mobile')$$, <pub id>), '按钮名不对');
select t.fails(format($$select public.record_game_click(%s, 'android', 'tablet')$$, <pub id>), '设备名不对');
select t.fails($$select public.record_game_click(999999, 'android', 'mobile')$$, '游戏不存在');
select t.fails($$select * from public.game_link_clicks$$, '游客不能直接读点击表');
select t.fails($$insert into public.game_link_clicks (game_id, button, device) values (1, 'android', 'mobile')$$, '游客不能直接写点击表');
-- 玩家同样不能读、不能看统计
select t.login('00000000-0000-0000-0000-00000000000c');
select t.fails($$select * from public.game_link_clicks$$, '玩家不能直接读点击表');
select t.fails(format($$select * from public.admin_game_click_stats(%s)$$, <pub id>), '玩家看统计');

-- 下架后不能再记
-- （管理员把 landing-pub 下架 → 游客调用 record_game_click 失败 → 再上架）

-- 统计：插一条 8 天前的旧记录（reset role 后直接 insert，created_at = now() - interval '8 days'，button 'android'）
select t.login('00000000-0000-0000-0000-00000000000f', 'aal1');
select t.fails(format($$select * from public.admin_game_click_stats(%s)$$, <pub id>), '管理员 aal1 看统计');
select t.login('00000000-0000-0000-0000-00000000000f', 'aal2');
select t.ok((select total = 2 and last_7d = 1 from public.admin_game_click_stats(<pub id>) where button = 'android'), '安卓总数含旧记录，7 天内不含');
select t.ok((select total = 1 and last_7d = 1 from public.admin_game_click_stats(<pub id>) where button = 'pc'), 'PC 统计');
select t.ok((select count(*) = 2 from public.admin_game_click_stats(<pub id>)), '没点过的按钮不出现');
```

`<pub id>` 等用 `t.ids` 表存取（和第 2 批一样）。结尾 `reset role; drop schema t cascade; \echo 游戏专属页测试全部通过`。

- [ ] **Step 2: 跑测试，确认失败**

Run: `DATABASE_URL=postgres://postgres:postgres@localhost:5432/<空测试库> bash scripts/db-test.sh`
Expected: 前面的测试都通过，`game_landing_test.sql` 失败（`pc_url` 列不存在）。

- [ ] **Step 3: 写迁移 `20261207001100_game_landing.sql`**

1. `alter table public.games add column pc_url text check (pc_url ~ '^https?://' and char_length(pc_url) <= 500);`，并 `grant select (pc_url) on public.games to anon, authenticated;`
2. `create or replace function private.apply_game_fields(p_id bigint, p_data jsonb)`：把 `20261207000400_batch2_games.sql` 第 221 行开始的整个函数原样复制过来，在 `player_center_url = …` 下面加一行 `pc_url = case when p_data ? 'pc_url' then private.nz(p_data ->> 'pc_url') else g.pc_url end,`。`admin_create_game`、`admin_update_game` 都调用它，不用改。复制后 `revoke execute … from public, anon, authenticated` 重新写一遍（`create or replace` 会保留原来的权限，但写上更保险）。
3. 建表 `public.game_link_clicks`：`button text not null check (button in ('android','ios','pc','register','player_center'))`、`device text not null check (device in ('mobile','desktop'))`；索引 `(game_id, created_at)`；`enable row level security`；`revoke all on public.game_link_clicks from anon, authenticated;`（本地测试桩和 Supabase 都有默认授权，必须收回）。不建任何策略。
4. `record_game_click`：`security definer set search_path = ''`；游戏不存在或 `status <> 'published'` 时 `raise exception '游戏不存在或未上架' using errcode = 'P0002'`；然后 insert。按钮和设备的合法性交给表的 check 约束（报错即可）。`revoke … from public; grant execute … to anon, authenticated;`
5. `admin_game_click_stats`：`language plpgsql security definer`，先 `perform private.require_admin();`，再 `return query select button, count(*), count(*) filter (where created_at > now() - interval '7 days') from public.game_link_clicks where game_id = p_game_id group by button;`。`revoke … from public, anon; grant execute … to authenticated;`

- [ ] **Step 4: 跑测试，确认全部通过**

Run: 同 Step 2
Expected: 最后一行 `数据库测试全部通过`

- [ ] **Step 5: 提交（先问站长）**

```bash
git add supabase/migrations/20261207001100_game_landing.sql supabase/tests/game_landing_test.sql
git commit -m "游戏专属页：PC 链接、点击记录表与权限测试"
```

---

### Task 2: 按钮排序（共享纯函数）

**Files:**
- Create: `packages/shared/src/landing.ts`
- Create: `packages/shared/src/landing.test.ts`
- Modify: `packages/shared/src/index.ts`（加 `export * from "./landing";`）
- Modify: `packages/shared/tsconfig.json`（加 `"allowImportingTsExtensions": true`，测试文件要用 `./landing.ts` 导入，Node 直接跑 TS 需要扩展名）
- Modify: 根目录 `package.json`（加 `"test": "node --test packages/shared/src/*.test.ts"`）

**Interfaces:**
- Produces:
  ```ts
  export type GameButton = "android" | "ios" | "pc" | "register" | "player_center";
  export type DeviceKind = "android" | "ios" | "desktop";
  export const GAME_BUTTON_LABEL: Record<GameButton, string>;
  // { android: "安卓下载", ios: "iOS 下载", pc: "PC 下载", register: "注册账号", player_center: "玩家中心" }
  export function detectDevice(userAgent: string): DeviceKind;
  export function orderDownloads(
    device: DeviceKind,
    links: { android?: string | null; ios?: string | null; pc?: string | null },
  ): { button: "android" | "ios" | "pc"; href: string; primary: boolean }[];
  ```

- [ ] **Step 1: 写失败的测试 `landing.test.ts`**（`import { test } from "node:test"; import assert from "node:assert/strict"; import { … } from "./landing.ts";`）

```ts
const A = "https://a", I = "https://i", P = "https://p";
const keys = (r) => r.map((x) => `${x.button}${x.primary ? "*" : ""}`).join(",");

test("detectDevice", () => {
  assert.equal(detectDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), "android");
  assert.equal(detectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "ios");
  assert.equal(detectDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), "desktop"); // 设计文档：iPad 当电脑
  assert.equal(detectDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "desktop");
  assert.equal(detectDevice(""), "desktop");
});
test("安卓手机：安卓最亮排第一", () => assert.equal(keys(orderDownloads("android", { android: A, ios: I, pc: P })), "android*,ios,pc"));
test("iPhone：iOS 最亮排第一", () => assert.equal(keys(orderDownloads("ios", { android: A, ios: I, pc: P })), "ios*,android,pc"));
test("电脑有 PC：PC 最亮排第一", () => assert.equal(keys(orderDownloads("desktop", { android: A, ios: I, pc: P })), "pc*,android,ios"));
test("电脑没 PC：安卓 iOS 一样大", () => assert.equal(keys(orderDownloads("desktop", { android: A, ios: I })), "android*,ios*"));
test("设备对应的链接没填：按安卓、iOS、PC，第一个最亮", () => assert.equal(keys(orderDownloads("android", { ios: I, pc: P })), "ios*,pc"));
test("一个链接都没有", () => assert.deepEqual(orderDownloads("ios", { android: null, ios: "" }), []));
test("只有一个", () => assert.equal(keys(orderDownloads("desktop", { ios: I })), "ios*"));
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `pnpm test`
Expected: FAIL，找不到 `./landing.ts`

- [ ] **Step 3: 实现 `landing.ts`**

`detectDevice`：含 `Android` → `android`；含 `iPhone` 或 `iPod` → `ios`；其余 `desktop`。`orderDownloads`：空字符串和 null 当没填；规则按上面的测试。

- [ ] **Step 4: 跑测试和类型检查**

Run: `pnpm test` → 全部 PASS；`pnpm --filter @qingyi/shared typecheck` → 无错误

- [ ] **Step 5: 提交（先问站长）**

```bash
git add packages/shared package.json
git commit -m "共享：专属页下载按钮排序与设备判断"
```

---

### Task 3: 点击记录接口和带记录的按钮

**Files:**
- Create: `apps/web/app/api/games/click/route.ts`
- Create: `apps/web/components/game-landing/tracked-link.tsx`

**Interfaces:**
- Consumes: Task 1 `record_game_click`；Task 2 `GameButton`
- Produces:
  - `POST /api/games/click`，请求体 JSON `{ game_id: number, button: GameButton, device: "mobile" | "desktop" }`，成功 204，参数不对 400，数据库拒绝 400
  - `export function TrackedLink(props: { href: string; gameId: number; button: GameButton; device: "mobile" | "desktop"; className?: string; children: React.ReactNode })`（`"use client"`）

- [ ] **Step 1: 写接口**

用 `createClient()`（`@/lib/supabase/server`）调 `rpc("record_game_click", …)`。先读 `await request.text()`，长度超过 200 直接 400；`JSON.parse` 失败、`game_id` 不是正整数、`button` 不在 5 个键里、`device` 不是两者之一都 400。数据库报错时 `console.error(JSON.stringify({ event: "record_game_click_failed", message }))` 并返回 400。`export const dynamic = "force-dynamic"`。

- [ ] **Step 2: 写 `TrackedLink`**

渲染 `<a href target="_blank" rel="noopener noreferrer">`，`onClick` 里 `navigator.sendBeacon("/api/games/click", new Blob([JSON.stringify(…)], { type: "application/json" }))`，不 `preventDefault`，不改变跳转。`sendBeacon` 不存在时什么也不做。

- [ ] **Step 3: 验证接口**

Run: `pnpm dev:web`，然后：
```powershell
curl.exe -i -X POST http://localhost:<端口>/api/games/click -H "content-type: application/json" -d '{\"game_id\":1,\"button\":\"qq\",\"device\":\"mobile\"}'
```
Expected: `400`。换成本地一款已上架游戏的 id 和 `android` → `204`（需要本地 Supabase 已跑过 Task 1 的迁移；没有就在 Task 4 完成后用页面点按钮，在 Supabase 后台查表确认）。

- [ ] **Step 4: 提交（先问站长）**

```bash
git add apps/web/app/api/games/click apps/web/components/game-landing/tracked-link.tsx
git commit -m "前台：按钮点击记录接口"
```

---

### Task 4: 公告轮播和抽屉

**Files:**
- Create: `apps/web/components/game-landing/notices.tsx`（`"use client"`）
- Create: `packages/shared/src/notice.ts`（纯函数，方便测试）
- Modify: `packages/shared/src/index.ts`、`packages/shared/src/landing.test.ts`（或新建 `notice.test.ts`）

**Interfaces:**
- Produces:
  ```ts
  // packages/shared/src/notice.ts
  export function noticeText(body: unknown): string; // body 是 {"text": string} 时返回 text，其余返回 ""
  // notices.tsx
  export type Notice = { id: number; title: string; text: string; date: string }; // date 已格式化为北京时间 YYYY-MM-DD
  export function GameNotices(props: { notices: Notice[] }): React.ReactNode; // notices 为空时返回 null
  ```

- [ ] **Step 1: 写 `noticeText` 的失败测试**

```ts
test("noticeText", () => {
  assert.equal(noticeText({ text: "第一行\n第二行" }), "第一行\n第二行");
  assert.equal(noticeText({}), "");
  assert.equal(noticeText(null), "");
  assert.equal(noticeText({ text: 123 }), "");
});
```

- [ ] **Step 2: 跑 `pnpm test` 确认失败，实现 `noticeText`，再跑确认通过**

- [ ] **Step 3: 写 `GameNotices`**

一个组件渲染两部分，共享「当前选中第几条」的状态：
- **顶部中间的轮播**：一行公告标题，每 4 秒换下一条，旁边显示「2 / 5」；只有 1 条时不轮播；`prefers-reduced-motion` 时不加切换动画。点文字打开抽屉并选中这一条。
- **右上角「公告」按钮**：红色数字是公告条数，点开打开抽屉并选中第一条。
- **抽屉**：用原生 `<dialog>` + `showModal()`（自带 Esc 关闭、焦点移入，关闭后浏览器把焦点还给打开它的按钮）。点遮罩关闭：`onClick` 里判断 `e.target === dialogRef.current`。右边滑出；电脑宽约 60%，左栏列表、右栏正文；手机宽约 85%，先列表，点一条看正文，有「‹ 返回」。列表每条显示标题和日期。正文 `whitespace-pre-line`，用文本节点渲染，**不用 `dangerouslySetInnerHTML`**。
- 布局位置由父页面决定：组件导出的两部分通过 props 或者组件内部 `fixed` 定位都可以；保持和 `.superpowers/brainstorm/1819-1796648554/content/layout-a-v5-drawer.html` 草图一致。

- [ ] **Step 4: 类型检查**

Run: `pnpm typecheck` → 无错误

- [ ] **Step 5: 提交（先问站长）**

```bash
git add packages/shared apps/web/components/game-landing/notices.tsx
git commit -m "前台：游戏公告轮播与抽屉"
```

（手动检查放到 Task 5 页面完成后一起做。）

---

### Task 5: 改写专属页 + 首页活动过滤 + 访问统计脚本

**Files:**
- Modify: `apps/web/app/games/[slug]/page.tsx`（整页改写）
- Modify: `apps/web/app/page.tsx:36`（活动查询加 `.is("game_id", null)`）
- Modify: `apps/web/app/layout.tsx`（加 Cloudflare Web Analytics 脚本）

**Interfaces:**
- Consumes: Task 2 `detectDevice`、`orderDownloads`、`GAME_BUTTON_LABEL`；Task 3 `TrackedLink`；Task 4 `GameNotices`、`Notice`、`noticeText`

- [ ] **Step 1: 改写 `page.tsx`**

- 删掉评价、论坛、介绍、截图、宣传图、评分、官方账号相关的查询和 JSX，以及不再用到的 import（`ReviewForm`、`deleteMyReview`、`listPosts` 等组件文件本身保留不删）。`searchParams` 不再读。`generateMetadata` 保留。
- `GAME_COLS` 改为：`id, slug, name, icon_media_id, cover_media_id, version_info, android_url, ios_url, pc_url, register_url, player_center_url, status, release_at`。
- 并行查询：图标和封面的 `media`、`game_tags`（同现在的写法）、公告：
  `supabase.from("activities").select("id, title, body, created_at").eq("game_id", g.id).order("sort").order("created_at", { ascending: false })`
- 设备：`detectDevice((await headers()).get("user-agent") ?? "")`（`import { headers } from "next/headers"`）；点击记录的 `device` = `desktop` 时 `"desktop"`，否则 `"mobile"`。
- 不用 `SiteShell`。结构：
  - 外层 `relative h-dvh overflow-hidden bg-black text-white`。
  - 背景：`<img src={cover} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover">`，不加 `loading="lazy"`；可加缓慢放大动画，用 `motion-safe:` 前缀。上面盖一层底部渐变变暗。
  - 顶部一行：左 `<a href="/">← 青衣游戏</a>`，中间和右边是 `<GameNotices>`。
  - 中间偏下：图标、游戏名 `<h1>`、标签、下载按钮组（`orderDownloads` 结果，`primary` 的大而亮，其余小一号；只有一个时居中）、下面一排小按钮（`register_url`、`player_center_url`，有才显示）、版本号和上架日期（有才显示，日期用现有 `fmtDate`）。
  - `status === "unpublished"`：不显示下载组和注册、玩家中心按钮，显示一行「这款游戏已下架」。
  - 所有按钮用 `TrackedLink`。
- 公告转换：`{ id, title, text: noticeText(body), date: fmtDate(created_at) }`。

- [ ] **Step 2: 首页活动只取 `game_id` 为空的**

`apps/web/app/page.tsx` 第 36 行的查询加 `.is("game_id", null)`。上线前请站长在 Supabase SQL Editor 跑 `select id, title, game_id from activities where game_id is not null and deleted_at is null;`，有结果就告诉站长（这些活动改完后会从首页消失、出现在游戏专属页上）。

- [ ] **Step 3: 访问统计脚本**

`layout.tsx` 里读环境变量 `CF_ANALYTICS_TOKEN`（`import { env } from "cloudflare:workers"`，写法同 `lib/supabase/env.ts`），有值时在 `<body>` 末尾加：
```tsx
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token })} />
```
没值时不加。在 `apps/web/cloudflare.config.ts` 的 `env` 里不写死 token（站长在 Cloudflare 后台拿到后用 `cf` 设置为变量）；在 README「部署到 Cloudflare」一节加一行说明怎么设置。

- [ ] **Step 4: 类型检查和构建**

Run: `pnpm typecheck` 和 `pnpm build` → 都无错误

- [ ] **Step 5: 在浏览器里检查**（`pnpm dev:web`，用一款本地已上架、有封面的游戏）

逐条确认：
- 电脑尺寸：一屏不滚动；有 PC 链接时 PC 排第一最亮；没填的按钮不出现。
- 手机尺寸（安卓 UA、iPhone UA 各一次）：对应按钮最亮排第一。
- 公告：轮播每 4 秒换、显示「第几条 / 共几条」；点文字打开抽屉停在那一条；Esc、✕、点遮罩都能关；关上后焦点回到原按钮；手机上列表 →正文 →「‹ 返回」。
- 在后台建一条标题为 `<b>测试</b>` 的公告：页面上原样显示尖括号，不变粗。
- 没有公告：轮播和「公告」按钮都不出现。
- 把游戏下架：显示「这款游戏已下架」，没有下载和注册按钮。
- `?tab=reviews`、`?tab=forum` 打开的也是专属页。
- 首页活动轮播里没有游戏公告。
- 点一个下载按钮：新标签页打开，Network 里有一条 `/api/games/click` 返回 204。

- [ ] **Step 6: 提交（先问站长）**

```bash
git add apps/web/app/games apps/web/app/page.tsx apps/web/app/layout.tsx README.md
git commit -m "前台：游戏专属页（全屏封面、下载按钮、公告）"
```

---

### Task 6: 后台：PC 链接、点击数、公告管理

**Files:**
- Modify: `apps/admin/app/games/[id]/page.tsx`
- Modify: `apps/admin/lib/game-actions.ts`（`updateGame` 加 `pc_url`）
- Create: `apps/admin/app/games/[id]/notices/page.tsx`
- Create: `apps/admin/lib/notice-actions.ts`（`"use server"`）

**Interfaces:**
- Consumes: Task 1 `pc_url`、`admin_game_click_stats`；已有 `admin_save_activity(p_id, p_data)`、`admin_delete_activity(p_id)`；Task 2 `GAME_BUTTON_LABEL`
- Produces:
  ```ts
  // notice-actions.ts
  export async function saveNotice(form: FormData): Promise<void>;   // 字段：game_id, id(可空), title, text, starts_at, ends_at, is_visible, sort
  export async function deleteNotice(form: FormData): Promise<void>; // 字段：game_id, id
  ```

- [ ] **Step 1: 游戏编辑页**

- `select` 里加 `pc_url`；「下载与链接」卡片加 `<Input label="PC 下载" name="pc_url" …>`，说明文字改成「对应游戏专属页的按钮；不填的按钮不显示。」。`updateGame` 的 `p_data` 加 `pc_url: str(form, "pc_url")`。
- 新卡片「按钮点击数」：`supabase.rpc("admin_game_click_stats", { p_game_id: gameId })`，表格三列：按钮（`GAME_BUTTON_LABEL`）、总数、最近 7 天；5 个按钮都列出，没有记录的显示 0。
- 新卡片「公告」：显示这款游戏的公告条数和一个链接 `/games/{id}/notices`「管理公告」。

- [ ] **Step 2: 公告管理页 `/games/[id]/notices`**

- `requireAdmin()`；读游戏名；列出 `activities` 里 `game_id = id` 且 `deleted_at is null` 的公告（管理员能看到隐藏和过期的），按 `sort`、`created_at` 倒序。每条显示标题、显示状态（显示中 / 隐藏 / 未开始 / 已结束）、开始结束时间（`formatBeijing`）、「编辑」链接（`?edit=<id>`）和「删除」按钮。
- 页面下方一个表单（新建，或 `?edit=<id>` 时带入原值）：标题（`maxLength={40}`）、正文 `TextArea`、开始和结束时间（北京时间 `datetime-local`）、显示开关、排序。用现有 `Input`、`TextArea`、`SubmitButton`、`Notice`、`Shell`（`active="/games"`）。

- [ ] **Step 3: `notice-actions.ts`**

`saveNotice` 调 `admin_save_activity(p_id: id || null, p_data: { title, body: { text }, game_id, starts_at, ends_at, is_visible, sort })`，时间用 `fromBeijingInput(...) ?? ""`。注意 `admin_save_activity` 修改时会整条覆盖，所以每个字段都要传。成功或失败都 `redirect` 回 `/games/{game_id}/notices?ok=…` / `?error=…`（写法同 `game-actions.ts` 的 `back`）。`deleteNotice` 调 `admin_delete_activity`。

- [ ] **Step 4: 类型检查、构建、浏览器检查**

Run: `pnpm typecheck`、`pnpm build` → 无错误。`pnpm dev:admin` 里：填 PC 链接保存后再打开仍在；填 `ftp://x` 显示错误；新建、编辑、隐藏、删除一条公告，前台专属页对应变化；点击数卡片和数据库里的数字一致。

- [ ] **Step 5: 提交（先问站长）**

```bash
git add apps/admin
git commit -m "后台：PC 下载链接、按钮点击数、游戏公告管理"
```

---

### Task 7: 更新记录和交接

**Files:**
- Modify: `CHANGELOG.md`（「未发布」下加一条，写法同现有条目）
- Modify: `docs/handover-2026-12-07-game-landing.md`（第 1 节改成「已开发完，待推迁移和部署」）

- [ ] **Step 1: 写更新记录和交接**
- [ ] **Step 2: 全部检查**

Run: `pnpm test`、`pnpm typecheck`、`pnpm build`、`bash scripts/db-test.sh`（测试库）→ 全部通过

- [ ] **Step 3: 提交（先问站长）**，然后告诉站长上线的三步：`npx supabase db push --remote`（推迁移）、`pnpm deploy:web`、`pnpm deploy:admin`；以及在 Cloudflare 后台打开 Web Analytics 并设置 `CF_ANALYTICS_TOKEN`。
