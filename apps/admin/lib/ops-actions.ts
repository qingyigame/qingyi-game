"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";

function str(form: FormData, k: string): string {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function back(msg: { ok?: string; error?: string }): never {
  redirect(`/ops?${new URLSearchParams(msg as Record<string, string>)}`);
}

export async function saveOpsLink(form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_ops_link", {
    p_game: Number(str(form, "game_id")),
    p_data: { url: str(form, "url"), account: str(form, "account"), password: str(form, "password"), note: str(form, "note") },
  });
  if (error) back({ error: error.message || "保存失败，请稍后再试" });
  back({ ok: "已保存" });
}

export async function deleteOpsLink(form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_ops_link", { p_game: Number(str(form, "game_id")) });
  if (error) back({ error: error.message || "删除失败，请稍后再试" });
  back({ ok: "已删除" });
}
