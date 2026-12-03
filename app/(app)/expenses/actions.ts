"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STAGES } from "@/lib/constants";
import { loadExpenseCategories } from "@/lib/expense-categories";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";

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
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STAFF_LOCKED = "รายการนี้ถูกล็อกแล้ว (เกิน 24 ชั่วโมง หรือฝ่ายบัญชียืนยันบิลแล้ว) แก้ไขหรือลบไม่ได้";

function validate(input: ExpenseInput): string | null {
  if (!DATE_RE.test(input.expense_date)) return "กรุณาเลือกวันที่";
  if (!input.plant_id) return "กรุณาเลือก Plant";
  if (input.stage_name && !(STAGES as readonly string[]).includes(input.stage_name)) return "ขั้นตอนไม่ถูกต้อง";
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "จำนวนเงินต้องมากกว่า 0";
  if (input.amount > 99_999_999) return "จำนวนเงินสูงเกินไป";
  return null;
}

function refresh() {
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/activities");
}

export async function saveExpense(input: ExpenseInput): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  const problem = validate(input);
  if (problem) return { ok: false, error: problem };

  const row = {
    expense_date: input.expense_date,
    plant_id: input.plant_id,
    sub_plot_id: input.sub_plot_id || null,
    stage_name: input.stage_name || null,
    category: input.category,
    description: input.description.trim(),
    amount: Math.round(input.amount * 100) / 100,
    receipt_url: input.receipt_url || null,
  };

  const supabase = await createClient();
  const { categories } = await loadExpenseCategories(supabase);
  if (!categories.some((c) => c.name === input.category)) return { ok: false, error: "กรุณาเลือกหมวดค่าใช้จ่าย" };

  if (input.id) {
    const { data, error } = await supabase.from("expenses").update(row).eq("id", input.id).select("id");
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: profile.role === "staff" ? STAFF_LOCKED : NO_PERMISSION };
  } else {
    const { error } = await supabase.from("expenses").insert({ ...row, created_by: userId });
    if (error) {
      if (error.code === "42501") return { ok: false, error: "คุณบันทึกค่าใช้จ่ายได้เฉพาะ Plant ที่ได้รับมอบหมายเท่านั้น" };
      return { ok: false, error: thaiDbError(error) };
    }
  }

  refresh();
  return { ok: true };
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role === "admin") return { ok: false, error: "ฝ่ายบัญชีลบรายการไม่ได้ กรุณาติดต่อผู้บริหาร" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("expenses").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: profile.role === "staff" ? STAFF_LOCKED : NO_PERMISSION };

  refresh();
  return { ok: true };
}

export async function setExpenseVerified(id: string, verified: boolean): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role === "staff") return { ok: false, error: "เฉพาะฝ่ายบัญชีหรือผู้บริหารเท่านั้นที่ยืนยันบิลได้" };

  const supabase = await createClient();
  const patch = verified ? { verified: true } : { verified: false, locked: false };
  const { data, error } = await supabase.from("expenses").update(patch).eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}
