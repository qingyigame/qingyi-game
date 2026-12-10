"use server";

import { redirect } from "next/navigation";
import { createClient } from "./supabase";
import { fromBeijingInput } from "./time";

function str(form: FormData, k: string): string {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function ids(form: FormData, k: string): string[] {
  try {
    const v = JSON.parse(str(form, k) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** 「停用 / 启用」按钮带 set_active，优先于隐藏字段 is_active */
function active(form: FormData): boolean {
  const t = form.get("set_active");
  return t !== null ? t === "1" : form.get("is_active") !== "0";
}

function back(path: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

/** 数据库报错 → 给管理员看的中文（数据库函数本身已经写了中文提示） */
function dbError(e: { message?: string } | null): string {
  return e?.message || "保存失败，请稍后再试";
}

export async function createGame(form: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_game", {
    // 网址英文名可以不填：自动生成一个，例如 game-m4x7k2，之后随时可以改
    p_data: { slug: str(form, "slug").toLowerCase() || `game-${Date.now().toString(36)}`, name: str(form, "name") },
  });
  if (error) back("/games/new", { error: dbError(error) });
  redirect(`/games/${data}?ok=${encodeURIComponent("已创建草稿，补充资料后即可上架")}`);
}

export async function updateGame(form: FormData) {
  const id = Number(str(form, "id"));
  const supabase = await createClient();
  const p_data = {
    slug: str(form, "slug").toLowerCase(),
    name: str(form, "name"),
    summary: str(form, "summary"),
    description: String(form.get("description") ?? "").replace(/\r\n/g, "\n").trim(),
    developer: str(form, "developer"),
    publisher: str(form, "publisher"),
    version_info: str(form, "version_info"),
    android_url: str(form, "android_url"),
    ios_url: str(form, "ios_url"),
    pc_url: str(form, "pc_url"),
    register_url: str(form, "register_url"),
    register_invite_code: str(form, "register_invite_code"),
    player_center_url: str(form, "player_center_url"),
    release_at: fromBeijingInput(form.get("release_at")) ?? "",
    icon_media_id: str(form, "icon_media_id"),
    cover_media_id: str(form, "cover_media_id"),
    banner_media_ids: ids(form, "banner_media_ids"),
    screenshot_media_ids: ids(form, "screenshot_media_ids"),
    tag_ids: form.getAll("tag_ids").map(String),
  };
  const { error } = await supabase.rpc("admin_update_game", { p_id: id, p_data });
  if (error) back(`/games/${id}`, { error: dbError(error) });
  back(`/games/${id}`, { ok: "已保存" });
}

const STATUS_OK: Record<string, string> = {
  published: "已上架",
  unpublished: "已下架",
  draft: "已退回草稿",
  deleted: "已删除",
};

export async function setGameStatus(form: FormData) {
  const id = Number(str(form, "id"));
  const status = str(form, "status");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_game_status", { p_id: id, p_status: status });
  if (error) back(`/games/${id}`, { error: dbError(error) });
  if (status === "deleted") back("/games", { ok: "游戏已删除" });
  back(`/games/${id}`, { ok: STATUS_OK[status] ?? "已更新" });
}

export async function setFeatured(form: FormData) {
  const id = Number(str(form, "id"));
  const supabase = await createClient();
  const { error } = form.get("featured") === "1"
    ? await supabase.rpc("admin_set_featured", {
        p_game_id: id,
        p_sort: Number(str(form, "sort")) || 0,
        p_starts_at: fromBeijingInput(form.get("starts_at")),
        p_ends_at: fromBeijingInput(form.get("ends_at")),
      })
    : await supabase.rpc("admin_remove_featured", { p_game_id: id });
  if (error) back(`/games/${id}`, { error: dbError(error) });
  back(`/games/${id}`, { ok: form.get("featured") === "1" ? "推荐已保存" : "已取消推荐" });
}

export async function updateOfficialAccount(form: FormData) {
  const id = Number(str(form, "id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_official_account", {
    p_game_id: id,
    p_name: str(form, "official_name"),
    p_avatar_media_id: str(form, "official_avatar") || null,
  });
  if (error) back(`/games/${id}`, { error: dbError(error) });
  back(`/games/${id}`, { ok: "官方账号已保存" });
}

export async function saveTagGroup(form: FormData) {
  const supabase = await createClient();
  const id = str(form, "id");
  const { error } = await supabase.rpc("admin_save_tag_group", {
    p_id: id ? Number(id) : null,
    p_name: str(form, "name"),
    p_sort: Number(str(form, "sort")) || 0,
    p_is_active: active(form),
  });
  if (error) back("/tags", { error: dbError(error) });
  back("/tags", { ok: "标签组已保存" });
}

export async function saveTag(form: FormData) {
  const supabase = await createClient();
  const id = str(form, "id");
  const { error } = await supabase.rpc("admin_save_tag", {
    p_id: id ? Number(id) : null,
    p_group_id: Number(str(form, "group_id")),
    p_name: str(form, "name"),
    p_sort: Number(str(form, "sort")) || 0,
    p_is_active: active(form),
  });
  if (error) back("/tags", { error: dbError(error) });
  back("/tags", { ok: "标签已保存" });
}
