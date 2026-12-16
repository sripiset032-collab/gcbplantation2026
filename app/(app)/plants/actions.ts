"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { isPM, PM_ONLY_ERROR } from "@/lib/roles";

export interface PlantInput {
  id?: string;
  code: string;
  name: string;
  location: string;
  manager_name: string;
  dn_label: string;
  source: string;
  /** ค่าหญ้า (บาท/ตัน), "" = not set (step-16 SQL not run yet) */
  grass_cost_per_ton: string;
  /** ค่าหญ้าเมื่อตัดโดย SCG (step 20). "" = ไม่มีทางเลือก SCG · null = column not there yet (don't send) */
  grass_cost_scg_per_ton: string | null;
}

export interface SubPlotInput {
  id?: string;
  plant_id: string;
  name: string;
  crop_type: string;
  area_rai: number;
  budget: number;
  target_tons: number;
  target_revenue: number;
  planting_date: string | null;
  harvest_status_note: string;
  /** step 36: rai actually planted (null = whole area) · undefined = column not there yet (don't send) */
  planted_rai?: number | null;
}

const blank = (v: string) => v.trim() || null;

function refresh() {
  revalidatePath("/", "layout");
}

function validNumber(v: number) {
  return Number.isFinite(v) && v >= 0;
}

export async function savePlant(input: PlantInput): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่เพิ่มหรือแก้ไข Plant ได้" };

  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  if (!code || !name) return { ok: false, error: "กรุณากรอกรหัสและชื่อ Plant" };

  const row: Record<string, string | number | null> = {
    code,
    name,
    location: blank(input.location),
    manager_name: blank(input.manager_name),
    dn_label: blank(input.dn_label),
    source: blank(input.source),
  };
  const rateText = input.grass_cost_per_ton.trim().replace(/,/g, "");
  if (rateText) {
    const rate = Number(rateText);
    if (!validNumber(rate) || rate > 100_000) return { ok: false, error: "ค่าหญ้าต่อตันต้องเป็นตัวเลข 0 ขึ้นไป" };
    row.grass_cost_per_ton = Math.round(rate * 100) / 100;
  }
  if (input.grass_cost_scg_per_ton !== null) {
    const scgText = input.grass_cost_scg_per_ton.trim().replace(/,/g, "");
    if (scgText) {
      const rate = Number(scgText);
      if (!validNumber(rate) || rate > 100_000) return { ok: false, error: "ค่าหญ้ากรณีตัดโดย SCG ต้องเป็นตัวเลข 0 ขึ้นไป" };
      row.grass_cost_scg_per_ton = Math.round(rate * 100) / 100;
    } else if (input.id) {
      row.grass_cost_scg_per_ton = null;
    }
  }

  const supabase = await createClient();
  if (input.id) {
    const { data, error } = await supabase.from("plants").update(row).eq("id", input.id).select("id");
    if (error && /grass_cost_scg/.test(error.message ?? "")) return { ok: false, error: "กรุณารัน SQL ขั้นที่ 20 (step20-multi-plot-cut.sql) ใน Supabase ก่อน" };
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { error } = await supabase.from("plants").insert(row);
    if (error && /grass_cost_scg/.test(error.message ?? "")) return { ok: false, error: "กรุณารัน SQL ขั้นที่ 20 (step20-multi-plot-cut.sql) ใน Supabase ก่อน" };
    if (error) return { ok: false, error: thaiDbError(error) };
  }

  refresh();
  return { ok: true };
}

export async function deletePlant(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ลบ Plant ได้" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("plants").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}

export async function saveSubPlot(input: SubPlotInput): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };

  const name = input.name.trim();
  if (!input.plant_id || !name) return { ok: false, error: "กรุณาเลือก Plant และกรอกชื่อแปลงย่อย" };
  if (![input.area_rai, input.budget, input.target_tons, input.target_revenue].every(validNumber)) {
    return { ok: false, error: "ตัวเลขต้องเป็น 0 หรือมากกว่า" };
  }

  const row = {
    plant_id: input.plant_id,
    name,
    crop_type: input.crop_type.trim() || "หญ้าเนเปียร์",
    area_rai: input.area_rai,
    budget: input.budget,
    target_tons: input.target_tons,
    target_revenue: input.target_revenue,
    planting_date: input.planting_date || null,
    harvest_status_note: blank(input.harvest_status_note),
    ...(input.planted_rai !== undefined ? { planted_rai: input.planted_rai } : {}),
  };
  if (input.planted_rai !== undefined && input.planted_rai !== null && !validNumber(input.planted_rai)) return { ok: false, error: "ไร่ที่ปลูกจริงต้องเป็น 0 หรือมากกว่า" };

  const supabase = await createClient();
  if (input.id) {
    const { data, error } = await supabase.from("sub_plots").update(row).eq("id", input.id).select("id");
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { error } = await supabase.from("sub_plots").insert(row);
    if (error) return { ok: false, error: thaiDbError(error) };
  }

  refresh();
  return { ok: true };
}

export async function deleteSubPlot(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ลบแปลงย่อยได้" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("sub_plots").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}
