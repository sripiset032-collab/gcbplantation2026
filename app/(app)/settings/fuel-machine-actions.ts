"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { guessVehicleType, VEHICLE_TYPES } from "@/lib/fuel";
import { isPM } from "@/lib/roles";

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 19 (step19-fuel-details.sql) ใน Supabase";

async function editor() {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return null;
  return createClient();
}

function refresh() {
  revalidatePath("/settings");
  revalidatePath("/expenses");
}

function cleanName(raw: string): string | { error: string } {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { error: "กรุณากรอกชื่อเครื่องจักร" };
  if (name.length > 60) return { error: "ชื่อเครื่องจักรยาวเกิน 60 ตัวอักษร" };
  return name;
}

function machineError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "มีเครื่องจักรชื่อนี้อยู่แล้ว";
  if (error.code === "42P01" || error.code === "PGRST205") return NOT_READY;
  return thaiDbError(error);
}

export async function addFuelMachine(rawName: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const name = cleanName(rawName);
  if (typeof name !== "string") return { ok: false, ...name };

  const { data: last } = await supabase
    .from("fuel_machines")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle<{ sort_order: number }>();
  const base = { name, sort_order: (last?.sort_order ?? 0) + 1 };
  let { error } = await supabase.from("fuel_machines").insert({ ...base, vehicle_type: guessVehicleType(name) });
  // ยังไม่ได้รัน SQL ขั้นที่ 30 → บันทึกแบบเดิม
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ error } = await supabase.from("fuel_machines").insert(base));
  if (error) return { ok: false, error: machineError(error) };
  refresh();
  return { ok: true };
}

export async function renameFuelMachine(id: string, rawName: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const name = cleanName(rawName);
  if (typeof name !== "string") return { ok: false, ...name };

  const { data, error } = await supabase.from("fuel_machines").update({ name }).eq("id", id).select("id");
  if (error) return { ok: false, error: machineError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

export async function setFuelMachineActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("fuel_machines").update({ active }).eq("id", id).select("id");
  if (error) return { ok: false, error: machineError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

/** Step 20: mark which machines are the cutting truck (fuel ÷ tons cut = ค่าตัด บาท/ตัน) */
export async function setFuelMachineCutter(id: string, isCutter: boolean): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("fuel_machines").update({ is_cutter: isCutter }).eq("id", id).select("id");
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 20 (step20-multi-plot-cut.sql) ใน Supabase" };
    return { ok: false, error: machineError(error) };
  }
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  revalidatePath("/activities");
  return { ok: true };
}

/** Step 30: ประเภทรถ ใช้จัดกลุ่มในหน้าน้ำมัน ÷ ตัน */
export async function setFuelMachineType(id: string, vehicleType: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  if (!(VEHICLE_TYPES as readonly string[]).includes(vehicleType)) return { ok: false, error: "ประเภทรถไม่ถูกต้อง" };
  const { data, error } = await supabase.from("fuel_machines").update({ vehicle_type: vehicleType }).eq("id", id).select("id");
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 30 (step30-fuel-all.sql) ใน Supabase" };
    return { ok: false, error: machineError(error) };
  }
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  revalidatePath("/fuel");
  return { ok: true };
}

export async function deleteFuelMachine(id: string): Promise<ActionResult> {
  const supabase = await editor();
  if (!supabase) return { ok: false, error: NO_PERMISSION };
  const { data, error } = await supabase.from("fuel_machines").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: machineError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}
