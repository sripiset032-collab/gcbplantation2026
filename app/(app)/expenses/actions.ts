"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STAGES } from "@/lib/constants";
import { loadExpenseCategories } from "@/lib/expense-categories";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { computeShares, mainPlotOf, type SplitMode } from "@/lib/expense-split";
import { FUEL_TYPES, validPurposeName, allocationTotal, isFuelCategory, round2, type FuelAllocation } from "@/lib/fuel";
import { isPM } from "@/lib/roles";
import { COST_KIND_LABEL, PLANTING_NAME, REPAIR_NAME, type CostKind } from "@/lib/cost-kind";

export interface ExpenseInput {
  id?: string;
  expense_date: string;
  plant_id: string;
  /** null = ส่วนกลาง Plant (common overhead) */
  sub_plot_id: string | null;
  stage_name: string | null;
  category: string;
  description: string;
  amount: number;
  receipt_url: string | null;
  /** Only for the fuel category (ค่าน้ำมัน) */
  fuel_type?: string | null;
  fuel_price_per_liter?: number | null;
  fuel_allocation?: FuelAllocation[] | null;
  /** Step 24: แบ่งบิลนี้ให้หลายแปลง (ตาม % หรือตันโดยประมาณ) · null = แปลงเดียว/ส่วนกลาง */
  plot_split?: { mode: SplitMode; plots: { sub_plot_id: string; value: number }[] } | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STAFF_LOCKED = "รายการนี้ถูกล็อกแล้ว (เกิน 24 ชั่วโมง หรือ Project manager ยืนยันบิลแล้ว) แก้ไขไม่ได้";

const FUEL_NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 19 (step19-fuel-details.sql) ใน Supabase จึงบันทึกรายละเอียดค่าน้ำมันไม่ได้";

const NEEDS_69 = "ยังไม่ได้รัน SQL ขั้นที่ 69 (step69-repair-stage.sql) ใน Supabase จึงเลือกงานซ่อมไม่ได้";

function fuelDbError(error: { code?: string; message: string }): string {
  if (error.code === "23514" && error.message.includes("stage_name")) return NEEDS_69;
  if (error.code === "23514" && error.message.includes("fuel_allocation")) {
    return "ยอดที่แบ่งให้เครื่องจักรรวมกันเกินยอดค่าน้ำมัน กรุณาแก้ให้ไม่เกินยอดรวม";
  }
  if (error.code === "23514" && error.message.includes("fuel_type")) return "ชนิดน้ำมันไม่ถูกต้อง";
  return thaiDbError(error);
}

function validate(input: ExpenseInput): string | null {
  if (!DATE_RE.test(input.expense_date)) return "กรุณาเลือกวันที่";
  if (!input.plant_id) return "กรุณาเลือก Plant";
  if (input.stage_name && !(STAGES as readonly string[]).includes(input.stage_name)) return "ขั้นตอนไม่ถูกต้อง";
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "จำนวนเงินต้องมากกว่า 0";
  if (input.amount > 99_999_999) return "จำนวนเงินสูงเกินไป";
  if (isFuelCategory(input.category)) {
    if (!input.fuel_type || !(FUEL_TYPES as readonly string[]).includes(input.fuel_type)) return "กรุณาเลือกชนิดน้ำมัน";
    const price = input.fuel_price_per_liter;
    if (price == null || !Number.isFinite(price) || price <= 0) return "กรุณากรอกราคาน้ำมันต่อลิตร";
    if (price > 1000) return "ราคาน้ำมันต่อลิตรสูงเกินไป";
    for (const a of input.fuel_allocation ?? []) {
      if (!a.machine?.trim()) return "ชื่อเครื่องจักรไม่ถูกต้อง";
      if (!Number.isFinite(a.amount) || a.amount < 0) return `ยอดของ ${a.machine} ไม่ถูกต้อง`;
      if (a.purpose && !validPurposeName(a.purpose)) return `งานที่ใช้ ${a.machine} ไม่ถูกต้อง`;
    }
    const used = allocationTotal(input.fuel_allocation);
    if (used > round2(input.amount)) return "ยอดที่แบ่งให้เครื่องจักรรวมกันเกินยอดค่าน้ำมัน กรุณาแก้ให้ไม่เกินยอดรวม";
  }
  return null;
}

function refresh() {
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/activities");
  revalidatePath("/fuel");
}

export async function saveExpense(input: ExpenseInput): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  const problem = validate(input);
  if (problem) return { ok: false, error: problem };

  let split = null;
  if (input.plot_split && input.plot_split.plots.length > 1) {
    const r = computeShares(input.plot_split.mode, input.plot_split.plots);
    if (typeof r === "string") return { ok: false, error: r };
    split = r;
  }

  const row = {
    expense_date: input.expense_date,
    plant_id: input.plant_id,
    sub_plot_id: split ? mainPlotOf(split) : input.sub_plot_id || null,
    stage_name: input.stage_name || null,
    category: input.category,
    description: input.description.trim(),
    amount: Math.round(input.amount * 100) / 100,
    receipt_url: input.receipt_url || null,
  };
  const fuel = isFuelCategory(input.category);
  const fuelRow = {
    fuel_type: fuel ? input.fuel_type : null,
    fuel_price_per_liter: fuel ? round2(input.fuel_price_per_liter ?? 0) : null,
    fuel_allocation: fuel
      ? (input.fuel_allocation ?? [])
          .filter((a) => a.amount > 0)
          .map((a) => {
            const note = (a.note ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
            const purpose = a.purpose && validPurposeName(a.purpose) ? a.purpose : null;
            return { machine: a.machine.trim(), amount: round2(a.amount), ...(note ? { note } : {}), ...(purpose ? { purpose } : {}) };
          })
      : null,
  };

  const supabase = await createClient();
  const { categories } = await loadExpenseCategories(supabase);
  if (!categories.some((c) => c.name === input.category)) return { ok: false, error: "กรุณาเลือกหมวดค่าใช้จ่าย" };

  // Fuel columns come from the step-19 SQL. If they are missing, other categories still save.
  // plot_split comes from the step-24 SQL: only sent when used (or editing, to clear it)
  const splitRow = split || input.id ? { plot_split: split } : {};
  const fullRow = { ...row, ...fuelRow, ...splitRow };
  const missingColumn = (e: { code?: string } | null) => e?.code === "PGRST204" || e?.code === "42703";
  const splitMissing = (e: { code?: string; message?: string } | null) => missingColumn(e) && /plot_split/.test(e?.message ?? "");
  const NEEDS_24 = "ยังไม่ได้รัน SQL ขั้นที่ 24 (step24.sql) ใน Supabase จึงแบ่งค่าใช้จ่ายหลายแปลงไม่ได้";

  if (input.id) {
    let { data, error } = await supabase.from("expenses").update(fullRow).eq("id", input.id).select("id");
    if (splitMissing(error)) {
      if (split) return { ok: false, error: NEEDS_24 };
      ({ data, error } = await supabase.from("expenses").update({ ...row, ...fuelRow }).eq("id", input.id).select("id"));
    }
    if (missingColumn(error)) {
      if (fuel) return { ok: false, error: FUEL_NOT_READY };
      ({ data, error } = await supabase.from("expenses").update(row).eq("id", input.id).select("id"));
    }
    if (error) return { ok: false, error: fuelDbError(error) };
    if (!data?.length) return { ok: false, error: profile.role === "staff" ? STAFF_LOCKED : NO_PERMISSION };
  } else {
    let { error } = await supabase.from("expenses").insert({ ...fullRow, created_by: userId });
    if (splitMissing(error)) return { ok: false, error: NEEDS_24 };
    if (missingColumn(error)) {
      if (fuel) return { ok: false, error: FUEL_NOT_READY };
      ({ error } = await supabase.from("expenses").insert({ ...row, created_by: userId }));
    }
    if (error) {
      if (error.code === "42501") return { ok: false, error: "คุณบันทึกค่าใช้จ่ายได้เฉพาะ Plant ที่ได้รับมอบหมายเท่านั้น" };
      return { ok: false, error: fuelDbError(error) };
    }
  }

  refresh();
  return { ok: true };
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "ลบค่าใช้จ่ายได้เฉพาะ Project manager" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("expenses").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}

export async function setExpenseVerified(id: string, verified: boolean): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ยืนยันบิลได้" };

  const supabase = await createClient();
  const patch = verified ? { verified: true } : { verified: false, locked: false };
  const { data, error } = await supabase.from("expenses").update(patch).eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}

/**
 * Step 31: ยืนยันบิลหลายรายการพร้อมกัน (ฝ่ายบัญชี/ผู้บริหารเท่านั้น)
 * ข้ามรายการอัตโนมัติจากการขาย และรายการที่ยืนยันแล้ว · RLS ของฐานข้อมูลยังตรวจสิทธิ์ซ้ำอีกชั้น
 */
export async function verifyExpensesBulk(ids: string[]): Promise<ActionResult & { count?: number }> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ยืนยันบิลได้" };
  const clean = [...new Set(ids.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 500);
  if (clean.length === 0) return { ok: false, error: "ยังไม่ได้เลือกรายการ" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expenses")
    .update({ verified: true })
    .in("id", clean)
    .eq("verified", false)
    .is("delivery_id", null)
    .select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true, count: data.length };
}

/** Step 69: PM เปลี่ยนประเภทต้นทุน (ดำเนินงาน / เพาะปลูก / งานซ่อม) หลายบิลพร้อมกัน — ไม่แตะยอดเงินและแปลง */
export async function setCostKindBulk(ids: string[], kind: CostKind): Promise<ActionResult & { count?: number }> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่เปลี่ยนประเภทต้นทุนหลายรายการได้" };
  if (!Object.hasOwn(COST_KIND_LABEL, kind)) return { ok: false, error: "ประเภทต้นทุนไม่ถูกต้อง" };
  const clean = [...new Set(ids.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 500);
  if (clean.length === 0) return { ok: false, error: "ยังไม่ได้เลือกรายการ" };

  const supabase = await createClient();
  const stage = kind === "planting" ? PLANTING_NAME : kind === "repair" ? REPAIR_NAME : null;
  let q = supabase.from("expenses").update({ stage_name: stage }).in("id", clean).is("delivery_id", null);
  // กลับเป็นค่าดำเนินงาน: ล้างเฉพาะบิลที่เป็นขั้นลงทุน ไม่ลบขั้นตอนอื่นที่ระบุไว้
  if (kind === "operating") q = q.in("stage_name", [PLANTING_NAME, REPAIR_NAME]);
  const { data, error } = await q.select("id");
  if (error) return { ok: false, error: error.code === "23514" ? NEEDS_69 : thaiDbError(error) };
  if (!data?.length) return kind === "operating" ? { ok: true, count: 0 } : { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true, count: data.length };
}
