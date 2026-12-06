# 更新记录

## 未发布

- 图片上传管道（阶段 2）：共用上传规则（头像 1 MB、帖子 5 MB×9、聊天/客服 5 MB、游戏图 10 MB）、文件头识别、R2 限时上传链接接口 `/api/uploads/sign`、浏览器端 WebP 压缩、测试页 `/dev/upload`（只在 `UPLOAD_TEST_ENABLED=1` 时开放）。
- `typecheck` 先运行 `cf workers types` 生成 Worker 类型。

- 搭建 pnpm monorepo：`apps/web`（前台）、`apps/admin`（后台）、`packages/shared`（共用代码）。
- 前台和后台使用 vinext 1.4，部署目标为 Cloudflare Workers，命令行工具为 `cf`。
- 两个 Worker 配置区域提示 `aws:ap-southeast-1`，开启 Workers Logs 和 Traces。
- 前台公开页启用 Workers Cache 边缘缓存；后台不缓存。
- 加入 `/api/health` 健康检查接口和 GitHub Actions 构建检查。
