"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { PRODUCTS } from "@/lib/constants";
import { canEditTargets } from "@/lib/sales-targets";
import { thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export interface TargetInputRow {
  plant_id: string;
  product: string;
  target_tons: number;
  price_per_ton: number;
}

const NEEDS_SQL = "ยังไม่ได้รัน SQL ขั้นที่ 25b (step25b-sales-targets.sql) ใน Supabase";

/** Save the same rows to each month in `months` (0–11) of `year`. Rows with 0 ตัน and 0 ราคา are removed. */
export async function saveTargets(input: { year: number; months: number[]; rows: TargetInputRow[] }): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  if (!(await canEditTargets(supabase))) return { ok: false, error: "แก้แผนเป้าได้เฉพาะผู้ที่ได้รับสิทธิ์ (คุณศุมิตรา ศรีพิเศษ)" };
  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2100) return { ok: false, error: "ปีไม่ถูกต้อง" };
  const months = [...new Set(input.months)].filter((m) => Number.isInteger(m) && m >= 0 && m <= 11);
  if (!months.length) return { ok: false, error: "กรุณาเลือกเดือน" };
  for (const r of input.rows) {
    if (!r.plant_id || !(PRODUCTS as readonly string[]).includes(r.product)) return { ok: false, error: "ข้อมูลแหล่ง/สินค้าไม่ถูกต้อง" };
    if (![r.target_tons, r.price_per_ton].every((v) => Number.isFinite(v) && v >= 0)) {
      return { ok: false, error: "ตันและราคาต้องเป็นตัวเลขไม่ติดลบ" };
    }
  }

  const keyMonths = months.map((m) => `${input.year}-${String(m + 1).padStart(2, "0")}-01`);
  const filled = input.rows.filter((r) => r.target_tons > 0 || r.price_per_ton > 0);
  const empty = input.rows.filter((r) => !(r.target_tons > 0 || r.price_per_ton > 0));

  if (filled.length) {
    const payload = keyMonths.flatMap((month) =>
      filled.map((r) => ({
        month,
        plant_id: r.plant_id,
        product: r.product,
        target_tons: Math.round(r.target_tons * 1000) / 1000,
        price_per_ton: Math.round(r.price_per_ton * 100) / 100,
        target_amount: Math.round(r.target_tons * r.price_per_ton * 100) / 100,
        updated_at: new Date().toISOString(),
      })),
    );
    const { error } = await supabase.from("sales_targets").upsert(payload, { onConflict: "month,plant_id,product" });
    if (error) return { ok: false, error: error.code === "42P01" || error.message.includes("sales_targets") ? NEEDS_SQL : thaiDbError(error) };
  }
  for (const r of empty) {
    const { error } = await supabase
      .from("sales_targets")
      .delete()
      .in("month", keyMonths)
      .eq("plant_id", r.plant_id)
      .eq("product", r.product);
    if (error) return { ok: false, error: error.code === "42P01" ? NEEDS_SQL : thaiDbError(error) };
  }

  revalidatePath("/targets");
  revalidatePath("/dashboard");
  return { ok: true };
}
