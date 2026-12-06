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
    },
  }),
});
