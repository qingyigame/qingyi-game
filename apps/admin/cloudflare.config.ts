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
    },
  }),
});
