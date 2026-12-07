"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { COMMENT_BODY_MAX, POST_BODY_MAX, POST_IMAGES_MAX, POST_TITLE_MAX, REPORT_DETAIL_MAX } from "@qingyi/shared";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireLogin(next: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect(`/login?next=${encodeURIComponent(next)}`);
  return supabase;
}

function mediaIds(form: FormData): string[] {
  return String(form.get("media_ids") ?? "").split(",").filter((s) => UUID.test(s));
}

/** 只允许站内相对路径，防止跳到别的网站 */
function safeBack(v: FormDataEntryValue | null, fallback: string): string {
  const s = String(v ?? "");
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

export async function savePost(_: FormState, form: FormData): Promise<FormState> {
  const postId = Number(form.get("post_id")) || null;
  const gameId = Number(form.get("game_id"));
  const category = String(form.get("category") ?? "");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const images = mediaIds(form);
  if (!title || title.length > POST_TITLE_MAX) return { error: `标题需要 1–${POST_TITLE_MAX} 字` };
  if (body.length > POST_BODY_MAX) return { error: `正文不能超过 ${POST_BODY_MAX} 字` };
  if (images.length > POST_IMAGES_MAX) return { error: `最多 ${POST_IMAGES_MAX} 张图片` };
  const supabase = await requireLogin(postId ? `/posts/${postId}/edit` : `/posts/new?game=${gameId}`);
  let id = postId;
  if (postId) {
    const { error } = await supabase.rpc("edit_post", {
      p_id: postId, p_category: category, p_title: title, p_body: body, p_media_ids: images,
    });
    if (error) return { error: error.message || "保存失败" };
  } else {
    const key = String(form.get("client_key") ?? "");
    const { data, error } = await supabase.rpc("create_post", {
      p_game_id: gameId, p_category: category, p_title: title, p_body: body, p_media_ids: images,
      p_client_key: UUID.test(key) ? key : null,
    });
    if (error) return { error: error.message || "发布失败" };
    id = data as number;
  }
  redirect(`/posts/${id}`);
}

export async function deletePost(form: FormData) {
  const id = Number(form.get("post_id"));
  const supabase = await requireLogin(`/posts/${id}`);
  await supabase.rpc("delete_post", { p_id: id });
  redirect(`/posts/${id}`);
}

export async function saveComment(_: FormState, form: FormData): Promise<FormState> {
  const postId = Number(form.get("post_id"));
  const parentId = Number(form.get("parent_id")) || null;
  const body = String(form.get("body") ?? "").trim();
  const media = mediaIds(form)[0] ?? null;
  if (!body && !media) return { error: "写点什么吧" };
  if (body.length > COMMENT_BODY_MAX) return { error: `评论不能超过 ${COMMENT_BODY_MAX} 字` };
  const supabase = await requireLogin(`/posts/${postId}`);
  const { data, error } = await supabase.rpc("create_comment", {
    p_post_id: postId, p_body: body, p_parent_id: parentId, p_media_id: media,
  });
  if (error) return { error: error.message || "发送失败" };
  revalidatePath(`/posts/${postId}`);
  redirect(`/posts/${postId}#c${parentId ?? data}`);
}

export async function deleteComment(form: FormData) {
  const postId = Number(form.get("post_id"));
  const supabase = await requireLogin(`/posts/${postId}`);
  await supabase.rpc("delete_comment", { p_id: Number(form.get("comment_id")) });
  redirect(`/posts/${postId}`);
}

/** 点赞帖子 / 收藏帖子 / 点赞评论 */
export async function toggle(form: FormData) {
  const kind = String(form.get("kind"));
  const id = Number(form.get("id"));
  const back = safeBack(form.get("back"), "/forum");
  const supabase = await requireLogin(back);
  const fn = kind === "favorite" ? "toggle_post_favorite" : kind === "comment_like" ? "toggle_comment_like" : "toggle_post_like";
  const arg = kind === "comment_like" ? { p_comment_id: id } : { p_post_id: id };
  await supabase.rpc(fn, arg);
  redirect(back);
}

export async function submitReport(_: FormState, form: FormData): Promise<FormState> {
  const type = String(form.get("target_type") ?? "");
  const target = String(form.get("target_id") ?? "");
  const reason = String(form.get("reason") ?? "");
  const detail = String(form.get("detail") ?? "").trim();
  if (!reason) return { error: "请选择举报原因" };
  if (detail.length > REPORT_DETAIL_MAX) return { error: `说明不能超过 ${REPORT_DETAIL_MAX} 字` };
  const supabase = await requireLogin(`/report?type=${type}&id=${encodeURIComponent(target)}`);
  const { error } = await supabase.rpc("submit_report", {
    p_target_type: type, p_target_id: target, p_reason: reason, p_detail: detail, p_evidence: [],
  });
  if (error) return { error: error.message || "提交失败" };
  return { ok: "已收到举报，我们会尽快处理。" };
}
