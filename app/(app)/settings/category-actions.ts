"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { isPM } from "@/lib/roles";

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 12 (step12-expense-categories.sql) ใน Supabase";

async function editor() {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return null;
  return createClient();
}

function refresh() {
  revalidatePath("/settings");
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

function cleanName(raw: string): string | { error: string } {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { error: "กรุณากรอกชื่อหมวด" };
  if (name.length > 60) return { error: "ชื่อหมวดยาวเกิน 60 ตัวอักษร" };
  return name;
}

function categoryError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "มีหมวดชื่อนี้อยู่แล้ว";
  if (error.code === "23503") return "หมวดนี้มีรายการค่าใช้จ่ายใช้อยู่ ลบไม่ได้ ให้กด \"ซ่อน\" แทน";
  if (error.code === "42P01" || error.code === "PGRST205") return NOT_READY;
  return thaiDbError(error);
}

export async function addExpenseCategory(rawName: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const name = cleanName(rawName);
  if (typeof name !== "string") return { ok: false, ...name };

  const { data: last } = await supabase
    .from("expense_categories")
    .select("sort_order")
    .lt("sort_order", 100)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle<{ sort_order: number }>();
  const { error } = await supabase.from("expense_categories").insert({ name, sort_order: (last?.sort_order ?? 0) + 1 });
  if (error) return { ok: false, error: categoryError(error) };
  refresh();
  return { ok: true };
}

export async function renameExpenseCategory(id: string, rawName: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const name = cleanName(rawName);
  if (typeof name !== "string") return { ok: false, ...name };

  const { data, error } = await supabase.from("expense_categories").update({ name }).eq("id", id).select("id");
  if (error) return { ok: false, error: categoryError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

export async function setExpenseCategoryActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("expense_categories").update({ active }).eq("id", id).select("id");
  if (error) return { ok: false, error: categoryError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

export async function moveExpenseCategory(id: string, direction: -1 | 1): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("expense_categories").select("id, sort_order").order("sort_order").order("name");
  if (error) return { ok: false, error: categoryError(error) };

  const ids = (data ?? []).map((c) => c.id as string);
  const from = ids.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return { ok: true };
  [ids[from], ids[to]] = [ids[to], ids[from]];

  // Renumber 1..n so the order stays stable
  const current = new Map((data ?? []).map((c) => [c.id as string, Number(c.sort_order)]));
  for (const [i, cid] of ids.entries()) {
    if (current.get(cid) === i + 1) continue;
    const { error: e } = await supabase.from("expense_categories").update({ sort_order: i + 1 }).eq("id", cid);
    if (e) return { ok: false, error: categoryError(e) };
  }
  refresh();
  return { ok: true };
}

export async function deleteExpenseCategory(id: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("expense_categories").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: categoryError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}
