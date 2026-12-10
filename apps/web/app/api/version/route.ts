// 当前部署的版本号；前台页面拿它和自己的版本比，不同就提示刷新
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ v: __BUILD_ID__ }, { headers: { "Cache-Control": "no-store" } });
}
