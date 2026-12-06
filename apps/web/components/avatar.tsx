import { defaultAvatarColor } from "@qingyi/shared";

export function Avatar({ url, n, size = 40 }: { url: string | null; n: number | null; size?: number }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="头像" width={size} height={size} className="rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return <span className="inline-block rounded-full" style={{ width: size, height: size, background: defaultAvatarColor(n ?? 1) }} />;
}
