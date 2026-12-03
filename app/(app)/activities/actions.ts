"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_STATUSES } from "@/lib/constants";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";

export interface ActivityInput {
  id?: string;
  plant_id: string;
  sub_plot_id: string;
  stage_index: number;
  task_name: string;
  plan_date: string | null;
  actual_date: string | null;
  plan_percent: number;
  actual_percent: number;
  status: string;
  photo_url: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validate(input: ActivityInput): string | null {
  if (!input.plant_id || !input.sub_plot_id) return "กรุณาเลือก Plant และแปลงย่อย";
  if (!Number.isInteger(input.stage_index) || input.stage_index < 0 || input.stage_index > 4) return "กรุณาเลือกขั้นตอน";
  if (!input.task_name.trim()) return "กรุณากรอกชื่อกิจกรรม";
  for (const p of [input.plan_percent, input.actual_percent]) {
    if (!Number.isFinite(p) || p < 0 || p > 100) return "เปอร์เซ็นต์ต้องอยู่ระหว่าง 0–100";
  }
  for (const d of [input.plan_date, input.actual_date]) {
    if (d && !DATE_RE.test(d)) return "รูปแบบวันที่ไม่ถูกต้อง";
  }
  if (!(ACTIVITY_STATUSES as readonly string[]).includes(input.status)) return "กรุณาเลือกสถานะ";
  return null;
}

function refresh() {
  revalidatePath("/activities");
  revalidatePath("/dashboard");
}

export async function saveActivity(input: ActivityInput): Promise<ActionResult> {
  const { userId } = await requireSession();
  const problem = validate(input);
  if (problem) return { ok: false, error: problem };

  const row = {
    plant_id: input.plant_id,
    sub_plot_id: input.sub_plot_id,
    stage_index: input.stage_index,
    stage_name: "",
    task_name: input.task_name.trim(),
    plan_date: input.plan_date || null,
    actual_date: input.actual_date || null,
    plan_percent: input.plan_percent,
    actual_percent: input.actual_percent,
    status: input.status,
    photo_url: input.photo_url || null,
  };

  const supabase = await createClient();
  if (input.id) {
    const { data, error } = await supabase.from("activities").update(row).eq("id", input.id).select("id");
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { error } = await supabase.from("activities").insert({ ...row, created_by: userId });
    if (error) {
      if (error.code === "42501") {
        return { ok: false, error: "คุณบันทึกกิจกรรมได้เฉพาะ Plant ที่ได้รับมอบหมายเท่านั้น" };
      }
      return { ok: false, error: thaiDbError(error) };
    }
  }

  refresh();
  return { ok: true };
}

export async function deleteActivity(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะผู้บริหารเท่านั้นที่ลบกิจกรรมได้" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("activities").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}
