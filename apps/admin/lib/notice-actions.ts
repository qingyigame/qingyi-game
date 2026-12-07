"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";
import { fromBeijingInput } from "./time";

// 游戏公告 = activities 表里 game_id 是这款游戏的活动（设计文档 4.5）。只用标题和正文。

function str(form: FormData, k: string): string {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function back(gameId: number, msg: { ok?: string; error?: string }): never {
  redirect(`/games/${gameId}/notices?${new URLSearchParams(msg as Record<string, string>)}`);
}

export async function saveNotice(form: FormData) {
  const gameId = Number(str(form, "game_id"));
  const id = Number(str(form, "id")) || null;
  const supabase = await createClient();
  // admin_save_activity 修改时整条覆盖，所以每个字段都要传
  const { error } = await supabase.rpc("admin_save_activity", {
    p_id: id,
    p_data: {
      title: str(form, "title"),
      body: { text: String(form.get("text") ?? "").replace(/\r\n/g, "\n").trim() },
      game_id: gameId,
      starts_at: fromBeijingInput(form.get("starts_at")) ?? "",
      ends_at: fromBeijingInput(form.get("ends_at")) ?? "",
      is_visible: form.get("is_visible") === "1",
      sort: Number(str(form, "sort")) || 0,
    },
  });
  if (error) back(gameId, { error: error.message || "保存失败，请稍后再试" });
  back(gameId, { ok: id ? "公告已保存" : "公告已发布" });
}

export async function deleteNotice(form: FormData) {
  const gameId = Number(str(form, "game_id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_activity", { p_id: Number(str(form, "id")) });
  if (error) back(gameId, { error: error.message || "删除失败，请稍后再试" });
  back(gameId, { ok: "公告已删除" });
}
