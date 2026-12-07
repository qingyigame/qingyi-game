import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import "./globals.css";

export const metadata: Metadata = {
  title: "青衣游戏",
  description: "发现好游戏，和玩家一起聊。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Cloudflare Web Analytics：按网址看访问量（含每款游戏专属页）。没配置 token 就不加载。
  const analyticsToken = (env as unknown as { CF_ANALYTICS_TOKEN?: string }).CF_ANALYTICS_TOKEN;
  return (
    <html lang="zh-CN">
      <body>
        {children}
        {analyticsToken && (
          <script defer src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: analyticsToken })} />
        )}
      </body>
    </html>
  );
}
