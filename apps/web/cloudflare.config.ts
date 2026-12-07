import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersCacheConfig } from "@vinext/cloudflare/cache/config";

// 公开页（游戏库、游戏详情、论坛列表的游客版本）用 Workers Cache 做边缘缓存，降低每请求 CPU。
const cache = await createWorkersCacheConfig();

export default defineConfig({
  worker: defineWorker({
    ...cache,
    name: "qingyi-web",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-06",
    compatibilityFlags: ["nodejs_compat"],
    // 区域提示：让服务端渲染就近 Supabase（新加坡 ap-southeast-1）运行。
    placement: { region: "aws:ap-southeast-1" },
    // 开启 Workers Logs + Traces，可在 Cloudflare 后台查看每个请求的 CPU 时间。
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
      ...cache.env,
      ASSETS: bindings.assets(),
      // 图片上传（R2 的 S3 兼容接口）。值用 `cf` 设置为加密变量，不写进代码。
      R2_ACCOUNT_ID: bindings.secret(),
      R2_ACCESS_KEY_ID: bindings.secret(),
      R2_SECRET_ACCESS_KEY: bindings.secret(),
      // 公开桶访问地址。目前是 R2 自带的测试地址，正式上线换成自己的域名。
      R2_PUBLIC_BASE_URL: bindings.text("https://pub-e0e15ac9630447c093150ec2aa68a30e.r2.dev"),
      // 阶段 2 上传测试开关：设为 1 才开放 /dev/upload 和上传接口。
      UPLOAD_TEST_ENABLED: bindings.secret(),
      R2_PUBLIC_BUCKET: bindings.text("qingyi-public"),
      // Supabase 项目地址和 Publishable key：本来就公开给浏览器用，可以写在代码里。
      // 绝不能把 Secret key 写在这里。
      SUPABASE_URL: bindings.text("https://pmgzjopopgdluqopgyuw.supabase.co"),
      // Cloudflare Turnstile 人机验证的 Site Key（公开值）。改成空字符串 = 关闭。
      // Secret Key 不放这里，填在 Supabase 后台 Authentication → Attack Protection。
      TURNSTILE_SITE_KEY: bindings.text("0x4AAAAAAGi8mk1sPFOdSfJG"),
      SUPABASE_PUBLISHABLE_KEY: bindings.text("sb_publishable_y17QK3bIc-eSd1XleVvWaw_Ach3QvpN"),
      R2_PRIVATE_BUCKET: bindings.text("qingyi-private"),
      // Cloudflare Web Analytics 的 token（公开值）。Cloudflare 后台 → Web Analytics → 添加站点后复制。
      // 空字符串 = 不加载统计脚本。
      CF_ANALYTICS_TOKEN: bindings.text(""),
    },
  }),
});
