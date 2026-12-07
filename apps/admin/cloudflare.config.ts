import { bindings, defineConfig, defineWorker } from "cf/config";

// 管理后台：独立 Worker、独立域名，页面全部是登录后的私有内容，不做边缘缓存。
export default defineConfig({
  worker: defineWorker({
    name: "qingyi-admin",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-06",
    compatibilityFlags: ["nodejs_compat"],
    placement: { region: "aws:ap-southeast-1" },
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: true },
      traces: { enabled: true },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // 游戏图片直接由后台 Worker 写入公开桶（R2 绑定，不需要密钥）。
      PUBLIC_BUCKET: bindings.r2({ name: "qingyi-public" }),
      // 客服图片在私有桶：后台读写都经过 Worker，且先由数据库确认是管理员。
      PRIVATE_BUCKET: bindings.r2({ name: "qingyi-private" }),
      R2_PUBLIC_BASE_URL: bindings.text("https://pub-e0e15ac9630447c093150ec2aa68a30e.r2.dev"),
      // 和前台同一个 Supabase 项目。地址和 Publishable key 是公开值；Secret key 绝不能放这里。
      SUPABASE_URL: bindings.text("https://pmgzjopopgdluqopgyuw.supabase.co"),
      SUPABASE_PUBLISHABLE_KEY: bindings.text("sb_publishable_y17QK3bIc-eSd1XleVvWaw_Ach3QvpN"),
      // 和前台共用一个 Turnstile 组件；需在 Cloudflare 里把后台域名加进它的主机名列表。
      TURNSTILE_SITE_KEY: bindings.text("0x4AAAAAAGi8mk1sPFOdSfJG"),
    },
  }),
});
