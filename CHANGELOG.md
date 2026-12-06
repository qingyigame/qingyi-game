# 更新记录

## 未发布

- 搭建 pnpm monorepo：`apps/web`（前台）、`apps/admin`（后台）、`packages/shared`（共用代码）。
- 前台和后台使用 vinext 1.4，部署目标为 Cloudflare Workers，命令行工具为 `cf`。
- 两个 Worker 配置区域提示 `aws:ap-southeast-1`，开启 Workers Logs 和 Traces。
- 前台公开页启用 Workers Cache 边缘缓存；后台不缓存。
- 加入 `/api/health` 健康检查接口和 GitHub Actions 构建检查。
