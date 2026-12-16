"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { parsePolygon, polygonAreaRai } from "@/lib/geo";
import { canDrawPlots, isPM } from "@/lib/roles";

export type BoundaryResult = { ok: true; areaRai: number | null } | { ok: false; error: string };

/**
 * Saves (or clears, when geometry is null) a sub-plot's boundary drawn on the satellite map.
 * The area is always recomputed here; updateArea also copies it into sub_plots.area_rai.
 */
export async function saveSubPlotBoundary(input: {
  subPlotId: string;
  geometry: unknown | null;
  updateArea: boolean;
}): Promise<BoundaryResult> {
  const { profile, userId } = await requireSession();
  if (!canDrawPlots(profile.role)) {
    return { ok: false, error: "เฉพาะ Project manager และ Plantation staff เท่านั้นที่วาดขอบเขตแปลงได้" };
  }

  let row: Record<string, unknown>;
  let areaRai: number | null = null;
  if (input.geometry === null) {
    row = { boundary: null, boundary_area_rai: null, boundary_updated_at: new Date().toISOString(), boundary_updated_by: userId };
  } else {
    const parsed = parsePolygon(input.geometry);
    if (!parsed.ok) return parsed;
    areaRai = Math.round(polygonAreaRai(parsed.geom) * 100) / 100;
    row = {
      boundary: parsed.geom,
      boundary_area_rai: areaRai,
      boundary_updated_at: new Date().toISOString(),
      boundary_updated_by: userId,
    };
    // step 43: เปลี่ยนพื้นที่ไร่ของแปลงได้เฉพาะ PM (staff วาดขอบเขตได้อย่างเดียว)
    if (input.updateArea && isPM(profile.role)) row.area_rai = areaRai;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("sub_plots").update(row).eq("id", input.subPlotId).select("id");
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      return { ok: false, error: "ยังไม่ได้รันไฟล์ SQL ของ step 21 (step21-plot-map.sql) ใน Supabase" };
    }
    return { ok: false, error: thaiDbError(error) };
  }
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  // Area feeds the dashboard and % progress, so refresh everything when it changed.
  if (input.updateArea && areaRai !== null) revalidatePath("/", "layout");
  else revalidatePath("/map");
  return { ok: true, areaRai };
}

export async function clearSubPlotBoundary(subPlotId: string): Promise<ActionResult> {
  const res = await saveSubPlotBoundary({ subPlotId, geometry: null, updateArea: false });
  return res.ok ? { ok: true } : res;
}
