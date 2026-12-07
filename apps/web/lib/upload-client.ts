// 浏览器端：压缩图片 → 申请上传链接（服务端登记 media）→ 直传 R2。返回 media id 和预览地址。
import { UPLOAD_RULES } from "@qingyi/shared";
import { compressImage } from "@/lib/image-compress";

export function uploadPostImage(file: File) {
  return uploadImage(file, "post");
}

/** 聊天图片放私有桶，预览用本地地址，显示时走 /api/chat-media/<id> */
export function uploadChatImage(file: File) {
  return uploadImage(file, "chat");
}

/** 客服图片：私有桶，显示走 /api/support-media/<id> */
export function uploadSupportImage(file: File) {
  return uploadImage(file, "support");
}

async function uploadImage(file: File, purpose: "post" | "chat" | "support"): Promise<{ id: string; url: string }> {
  const { main } = await compressImage(file);
  const blob = main instanceof File ? main : main.blob;
  const type = main instanceof File ? main.type : "image/webp";
  if (blob.size > UPLOAD_RULES[purpose].maxBytes) throw new Error("图片不能超过 5 MB");
  const res = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ purpose, contentType: type, size: blob.size }),
  });
  const sign = (await res.json()) as { error?: string; uploadUrl: string; mediaId: string | null; publicUrl: string | null };
  if (!res.ok || !sign.mediaId) throw new Error(sign.error ?? "申请上传失败");
  const put = await fetch(sign.uploadUrl, { method: "PUT", headers: { "Content-Type": type }, body: blob });
  if (!put.ok) throw new Error(`上传失败（${put.status}）`);
  return { id: sign.mediaId, url: sign.publicUrl ?? URL.createObjectURL(blob) };
}
