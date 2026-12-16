"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { validPurposeName, VEHICLE_TYPES } from "@/lib/fuel";
import { createClient } from "@/lib/supabase/server";
import { isPM } from "@/lib/roles";

export interface FuelPlanInput {
  vehicleType: string;
  purpose: string;
  bahtPerTon: number | null;
  litersPerTon: number | null;
}

const ok = (n: number | null) => n === null || (Number.isFinite(n) && n >= 0 && n < 100000);

/** Step 30: แผนน้ำมันต่อตัน (owner/admin). Rows with both values empty are removed. */
export async function saveFuelPlans(rows: FuelPlanInput[]): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };
  for (const r of rows) {
    if (!(VEHICLE_TYPES as readonly string[]).includes(r.vehicleType) || !validPurposeName(r.purpose))
      return { ok: false, error: "ประเภทรถหรืองานไม่ถูกต้อง" };
    if (!ok(r.bahtPerTon) || !ok(r.litersPerTon)) return { ok: false, error: `แผนของ ${r.vehicleType} · ${r.purpose} ไม่ถูกต้อง` };
  }
  const supabase = await createClient();
  const keep = rows.filter((r) => r.bahtPerTon !== null || r.litersPerTon !== null);
  const drop = rows.filter((r) => r.bahtPerTon === null && r.litersPerTon === null);

  if (keep.length) {
    const { error } = await supabase.from("fuel_plans").upsert(
      keep.map((r) => ({
        vehicle_type: r.vehicleType,
        purpose: r.purpose,
        baht_per_ton: r.bahtPerTon,
        liters_per_ton: r.litersPerTon,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "vehicle_type,purpose" },
    );
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 30 (step30-fuel-all.sql) ใน Supabase" };
      return { ok: false, error: thaiDbError(error) };
    }
  }
  for (const r of drop) {
    await supabase.from("fuel_plans").delete().eq("vehicle_type", r.vehicleType).eq("purpose", r.purpose);
  }
  revalidatePath("/fuel");
  return { ok: true };
}
