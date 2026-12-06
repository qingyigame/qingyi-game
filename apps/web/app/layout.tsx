import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "青衣游戏",
  description: "发现好游戏，和玩家一起聊。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
