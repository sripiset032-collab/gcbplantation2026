"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { validPurposeName } from "@/lib/fuel";
import { loadStock } from "@/lib/fuel-draws";
import { createClient } from "@/lib/supabase/server";
import { canRecordMoney, isPM } from "@/lib/roles";

export interface FuelDrawInput {
  date: string;
  plantId: string;
  subPlotId: string | null;
  machine: string;
  purpose: string;
  liters: number;
  note: string;
}

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 30b (step30-fuel-all.sql) ใน Supabase";

function refresh() {
  revalidatePath("/fuel");
  revalidatePath("/expenses");
}

/** Step 30b: เบิกน้ำมันจากแกลลอนไปเติมรถ · ต้นทุน = ลิตร × ราคาเฉลี่ยของน้ำมันในแกลลอน Plant นั้น */
export async function saveFuelDraw(input: FuelDrawInput): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "กรุณาเลือกวันที่" };
  if (!input.plantId) return { ok: false, error: "กรุณาเลือก Plant" };
  if (!canRecordMoney(profile.role)) return { ok: false, error: NO_PERMISSION };
  if (profile.role === "staff" && profile.assigned_plant_id && profile.assigned_plant_id !== input.plantId) return { ok: false, error: NO_PERMISSION };
  const machine = input.machine.trim();
  if (!machine) return { ok: false, error: "กรุณาเลือกรถ/เครื่องจักร" };
  if (!validPurposeName(input.purpose)) return { ok: false, error: "กรุณาเลือกว่าใช้ทำอะไร" };
  if (!Number.isFinite(input.liters) || input.liters <= 0 || input.liters > 100000) return { ok: false, error: "จำนวนลิตรไม่ถูกต้อง" };

  const supabase = await createClient();
  const { ready, stock } = await loadStock(supabase, input.plantId);
  if (!ready) return { ok: false, error: NOT_READY };
  let price = stock[input.plantId]?.avgPrice ?? null;
  if (!price) {
    const { data } = await supabase
      .from("expenses")
      .select("fuel_price_per_liter")
      .like("category", "%น้ำมัน%")
      .not("fuel_price_per_liter", "is", null)
      .order("expense_date", { ascending: false })
      .limit(1)
      .maybeSingle<{ fuel_price_per_liter: number | string }>();
    price = Number(data?.fuel_price_per_liter) || null;
  }
  if (!price) return { ok: false, error: "ยังไม่มีราคาน้ำมันในระบบ กรุณาบันทึกค่าน้ำมันที่ซื้อเข้าแกลลอนก่อน" };

  const { error } = await supabase.from("fuel_draws").insert({
    draw_date: input.date,
    plant_id: input.plantId,
    sub_plot_id: input.subPlotId || null,
    machine,
    purpose: input.purpose,
    liters: Math.round(input.liters * 100) / 100,
    baht: Math.round(input.liters * price * 100) / 100,
    note: input.note.replace(/\s+/g, " ").trim().slice(0, 200) || null,
    created_by: userId,
  });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return { ok: false, error: NOT_READY };
    return { ok: false, error: thaiDbError(error) };
  }
  refresh();
  return { ok: true };
}

export async function deleteFuelDraw(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("fuel_draws").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

/**
 * Step 30c: เปลี่ยน "ใช้ทำอะไร" ของน้ำมันรายการเดิม (owner/admin)
 * bill = expense id (sets purpose on that machine's allocation), draw = fuel_draws id
 */
export async function setFuelUsePurpose(input: { source: "bill" | "draw"; id: string; machine: string; purpose: string }): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };
  if (!validPurposeName(input.purpose)) return { ok: false, error: "กรุณาเลือกงาน" };
  const supabase = await createClient();

  if (input.source === "draw") {
    const { data, error } = await supabase.from("fuel_draws").update({ purpose: input.purpose }).eq("id", input.id).select("id");
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { data: row, error: readError } = await supabase.from("expenses").select("fuel_allocation").eq("id", input.id).maybeSingle<{ fuel_allocation: unknown }>();
    if (readError) return { ok: false, error: thaiDbError(readError) };
    if (!row || !Array.isArray(row.fuel_allocation)) return { ok: false, error: "ไม่พบรายการค่าน้ำมันนี้" };
    let found = false;
    const next = (row.fuel_allocation as Record<string, unknown>[]).map((a) => {
      if (String(a.machine ?? "").trim() !== input.machine) return a;
      found = true;
      return { ...a, purpose: input.purpose };
    });
    if (!found) return { ok: false, error: "ไม่พบเครื่องจักรนี้ในรายการค่าน้ำมัน" };
    const { data, error } = await supabase.from("expenses").update({ fuel_allocation: next }).eq("id", input.id).select("id");
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  }
  refresh();
  return { ok: true };
}
