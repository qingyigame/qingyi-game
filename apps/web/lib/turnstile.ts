import { env } from "cloudflare:workers";

/** Turnstile 的 Site Key（公开值）。为空表示还没启用人机验证。 */
export function turnstileSiteKey(): string {
  return (env as unknown as { TURNSTILE_SITE_KEY?: string }).TURNSTILE_SITE_KEY ?? "";
}
