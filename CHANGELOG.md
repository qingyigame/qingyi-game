# 更新记录

## 未发布

- 数据库第 2 批（游戏，8 张表）：游戏、标签组、标签、游戏标签、官方账号、推荐位、评价、活动；评分总和/条数由函数维护，每小时重算加权分；附权限测试 `supabase/tests/batch2_games_test.sql`。
- 管理后台：顶部导航；游戏列表（按状态筛选、搜索）、新建游戏（自动建「运营组」官方账号）、编辑资料/图片/下载链接/标签、上架下架删除、设为推荐、官方账号；标签管理（新增、改名、排序、停用）。后台图片经 Worker 的 R2 绑定直接写入公开桶，服务端核对文件头。
- 管理后台登录：邮箱密码 + Turnstile → 验证器 App 两步验证（TOTP，首次扫码绑定）→ 后台首页；只有 `admin_users` 里的管理员能进；管理员账号不能登录前台。数据库迁移 3：新增 `am_i_admin()`。
- 注册、登录、忘记密码加 Cloudflare Turnstile 人机验证，令牌交给 Supabase Auth 校验。
- 个人资料设置页 `/settings`：改昵称（30 天一次）、签名、上传自己的头像（浏览器压缩成 400px WebP）或换默认头像；上传接口改为登录用户先在 media 表登记；数据库迁移 2：公开桶里已用上的图片可公开查路径，新增 `get_my_profile_meta`。
- 阶段 3 注册登录（第一版）：邮箱注册 + 邮件验证、登录、退出、忘记密码 / 重置密码、首次登录「完善资料」（昵称 + 20 个默认头像）；`proxy.ts` 刷新登录状态（游客不连 Supabase）；首页临时显示登录状态。
- 数据库第 1 批（用户与账号，9 张表）：玩家资料、个人设置、禁言封禁状态、处罚记录、管理员、后台日志、图片登记、系统设置、搜索历史；全部开启 RLS，公开资料只开放白名单字段，写入只能走数据库函数；附权限测试 `supabase/tests/batch1_accounts_test.sql` 和 CI 数据库测试任务。
- 图片上传管道（阶段 2）：共用上传规则（头像 1 MB、帖子 5 MB×9、聊天/客服 5 MB、游戏图 10 MB）、文件头识别、R2 限时上传链接接口 `/api/uploads/sign`、浏览器端 WebP 压缩、测试页 `/dev/upload`（只在 `UPLOAD_TEST_ENABLED=1` 时开放）。
- `typecheck` 先运行 `cf workers types` 生成 Worker 类型。

- 搭建 pnpm monorepo：`apps/web`（前台）、`apps/admin`（后台）、`packages/shared`（共用代码）。
- 前台和后台使用 vinext 1.4，部署目标为 Cloudflare Workers，命令行工具为 `cf`。
- 两个 Worker 配置区域提示 `aws:ap-southeast-1`，开启 Workers Logs 和 Traces。
- 前台公开页启用 Workers Cache 边缘缓存；后台不缓存。
- 加入 `/api/health` 健康检查接口和 GitHub Actions 构建检查。
