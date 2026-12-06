# 青衣游戏（Qingyi Game）

青衣游戏是一个集游戏发现、游戏资讯、游戏论坛和玩家社交于一体的游戏平台。

## 项目目标

打造一个快速、安全、易用、适配 PC 和移动设备的游戏社区。

## 项目模块

- 游戏发现与搜索
- 游戏分类与游戏库
- 游戏详情与玩家评价
- 游戏论坛与帖子互动
- 玩家关注、好友与私信
- 群聊系统
- 在线客服
- 活动与系统通知
- 独立管理后台

## 项目原则

- 优先采用低成本方案
- 重视页面加载速度
- PC 与移动端分别设计
- 安全性优先
- 保持代码结构清晰
- 方便未来扩展

## 项目状态

阶段 2：项目搭建（monorepo 骨架、部署实测、图片上传管道）。

## 技术栈

- 前台和后台：Next.js 写法（App Router），用 [vinext](https://github.com/cloudflare/vinext) 构建，部署到 Cloudflare Workers
- 数据库 / 登录 / 实时：Supabase（新加坡）
- 图片：Cloudflare R2
- 命令行：`cf`（Cloudflare 官方 CLI）、pnpm

## 目录

| 目录 | 内容 |
| --- | --- |
| `apps/web` | 玩家前台（Worker 名 `qingyi-web`） |
| `apps/admin` | 管理后台（Worker 名 `qingyi-admin`，独立域名） |
| `packages/shared` | 前后台共用的常量和工具 |

数据库迁移（`supabase/migrations`）等详细数据库设计确认后再加入。

## 本地运行（Windows）

需要 Node.js 26 和 pnpm。第一次运行：

```powershell
npm install -g pnpm@10.28.0
pnpm install
pnpm dev:web      # 前台：浏览器打开终端里显示的地址
pnpm dev:admin    # 后台
```

## 构建与检查

```powershell
pnpm build        # 构建前台和后台
pnpm typecheck    # 类型检查
```

## 部署到 Cloudflare

第一次部署前登录一次：

```powershell
pnpm --filter web exec cf auth login
```

然后：

```powershell
pnpm deploy:web
pnpm deploy:admin
```

两个 Worker 都配置了区域提示 `aws:ap-southeast-1`（靠近 Supabase）并开启了 Workers Logs 和 Traces。

## 开发规则

见架构文档「开发规则」一节。要点：每个功能一个分支和 PR；不提交 `.env`、数据库导出和备份；数据库只通过迁移文件变更；变更记录写在 `CHANGELOG.md`。
