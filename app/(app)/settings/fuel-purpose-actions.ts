"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { validPurposeName } from "@/lib/fuel";
import { isPM } from "@/lib/roles";

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 30c (step30-fuel-all.sql) ใน Supabase";

async function editor() {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return null;
  return createClient();
}

function refresh() {
  revalidatePath("/settings");
  revalidatePath("/expenses");
  revalidatePath("/fuel");
}

function dbError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "มีงานชื่อนี้อยู่แล้ว";
  if (error.code === "42P01" || error.code === "PGRST205") return NOT_READY;
  return thaiDbError(error);
}

/** Step 30c: เพิ่มงานที่ใช้น้ำมัน เช่น ปั้นคันดิน ขนอุปกรณ์ ไถผาน */
export async function addFuelPurpose(rawName: string, forCut: boolean): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const name = rawName.replace(/\s+/g, " ").trim();
  if (!validPurposeName(name)) return { ok: false, error: "กรุณากรอกชื่องาน (ไม่เกิน 40 ตัวอักษร)" };
  const { data: last } = await supabase.from("fuel_purposes").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle<{ sort_order: number }>();
  const { error } = await supabase.from("fuel_purposes").insert({ name, for_cut: forCut, sort_order: (last?.sort_order ?? 0) + 1 });
  if (error) return { ok: false, error: dbError(error) };
  refresh();
  return { ok: true };
}

export async function updateFuelPurpose(name: string, patch: { for_cut?: boolean; active?: boolean }): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("fuel_purposes").update(patch).eq("name", name).select("name");
  if (error) return { ok: false, error: dbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

export async function deleteFuelPurpose(name: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("fuel_purposes").delete().eq("name", name).select("name");
  if (error) return { ok: false, error: dbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}
