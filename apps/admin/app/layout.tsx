import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "青衣游戏 · 管理后台",
  description: "管理后台（内部使用）",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
