"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { REVIEW_CONTENT_MAX } from "@qingyi/shared";
import { createClient } from "@/lib/supabase/server";

export type ReviewState = { error?: string; ok?: string } | undefined;

export async function submitReview(_: ReviewState, form: FormData): Promise<ReviewState> {
  const gameId = Number(form.get("game_id"));
  const slug = String(form.get("slug") ?? "");
  const rating = Number(form.get("rating"));
  const content = String(form.get("content") ?? "").trim();
  if (!Number.isInteger(rating) || rating < 0 || rating > 10) return { error: "请选择 0–10 分" };
  if (content.length > REVIEW_CONTENT_MAX) return { error: `评价不能超过 ${REVIEW_CONTENT_MAX} 字` };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect(`/login?next=${encodeURIComponent(`/games/${slug}?tab=reviews`)}`);
  const { error } = await supabase.rpc("submit_review", { p_game_id: gameId, p_rating: rating, p_content: content });
  if (error) return { error: error.message || "提交失败，请稍后再试" };
  revalidatePath(`/games/${slug}`);
  return { ok: "评价已保存" };
}

export async function deleteMyReview(form: FormData) {
  const slug = String(form.get("slug") ?? "");
  const supabase = await createClient();
  await supabase.rpc("delete_my_review", { p_review_id: Number(form.get("review_id")) });
  redirect(`/games/${slug}?tab=reviews`);
}

export async function clearSearchHistory() {
  const supabase = await createClient();
  await supabase.rpc("clear_my_search_history");
  redirect("/search");
}
