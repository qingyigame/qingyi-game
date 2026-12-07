"use client";

import type { ClickEvent, GameButton } from "@qingyi/shared";

/** 外链按钮：点击时在后台发一条点击记录，不影响跳转 */
export function TrackedLink({ href, gameId, button, device, className, children }: {
  href: string;
  gameId: number;
  button: GameButton;
  device: ClickEvent["device"];
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={() => {
        const body: ClickEvent = { game_id: gameId, button, device };
        navigator.sendBeacon?.("/api/games/click", new Blob([JSON.stringify(body)], { type: "application/json" }));
      }}
    >
      {children}
    </a>
  );
}
