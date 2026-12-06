// 健康检查：部署后访问 /api/health 确认 Worker 正常运行。
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true, app: "admin", time: new Date().toISOString() });
}
