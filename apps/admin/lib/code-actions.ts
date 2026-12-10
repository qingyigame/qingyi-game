"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";
import { fromBeijingInput } from "./time";

function str(form: FormData, k: string): string {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function back(msg: { ok?: string; error?: string }): never {
  redirect(`/codes?${new URLSearchParams(msg as Record<string, string>)}`);
}

export async function saveCode(form: FormData) {
  const id = Number(str(form, "id")) || null;
  const supabase = await createClient();
  // admin_save_redeem_code 修改时整条覆盖，所以每个字段都要传
  const { error } = await supabase.rpc("admin_save_redeem_code", {
    p_id: id,
    p_data: {
      game_id: str(form, "game_id"),
      code: str(form, "code"),
      reward: str(form, "reward"),
      expires_at: fromBeijingInput(form.get("expires_at")) ?? "",
      is_visible: form.get("is_visible") === "1",
    },
  });
  if (error) back({ error: error.message || "保存失败，请稍后再试" });
  back({ ok: id ? "兑换码已保存" : "兑换码已添加" });
}

export async function deleteCode(form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_redeem_code", { p_id: Number(str(form, "id")) });
  if (error) back({ error: error.message || "删除失败，请稍后再试" });
  back({ ok: "兑换码已删除" });
}
