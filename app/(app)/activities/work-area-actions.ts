"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { thaiDbError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";
import type { PolygonGeometry } from "@/lib/geo";

export interface WorkMapData {
  plot: { id: string; name: string; areaRai: number; boundary: PolygonGeometry | null };
  /** other plots of the same Plant (outlines for orientation) */
  neighbours: { id: string; name: string; boundary: PolygonGeometry }[];
  /** earlier activities on this plot that have drawn areas (all history, newest first) */
  recent: { key: string; date: string | null; taskName: string; stageIndex: number; circles: WorkCircle[] }[];
}

/** Everything the "draw the worked area" map needs for one sub-plot, loaded only when it is opened. */
export async function getWorkMapData(
  subPlotId: string,
  excludeGroupId: string | null,
): Promise<{ ok: true; data: WorkMapData } | { ok: false; error: string }> {
  await requireSession();
  const supabase = await createClient();
  const { data: sp, error } = await supabase.from("sub_plots").select("*").eq("id", subPlotId).single();
  if (error || !sp) return { ok: false, error: "ไม่พบแปลงย่อย" };

  const since = new Date(Date.now() - 36_500 * 86_400_000).toISOString().slice(0, 10); // step 48c: whole history
  const [nbRes, actRes] = await Promise.all([
    supabase.from("sub_plots").select("*").eq("plant_id", sp.plant_id),
    supabase
      .from("activities")
      .select("id, group_id, task_name, stage_index, actual_date, plan_date, work_areas")
      .eq("sub_plot_id", subPlotId)
      .not("work_areas", "is", null)
      .or(`actual_date.gte.${since},actual_date.is.null`)
      .order("actual_date", { ascending: false })
      .limit(200),
  ]);

  return {
    ok: true,
    data: {
      plot: {
        id: sp.id,
        name: sp.name,
        areaRai: Number(sp.boundary_area_rai ?? sp.area_rai ?? 0),
        boundary: (sp.boundary as PolygonGeometry | null) ?? null,
      },
      neighbours: (nbRes.data ?? [])
        .filter((r) => r.id !== sp.id && r.boundary)
        .map((r) => ({ id: r.id, name: r.name, boundary: r.boundary as PolygonGeometry })),
      // Before the step-27 SQL the column is missing: just no history.
      recent: actRes.error
        ? []
        : (actRes.data ?? [])
            .filter((a) => !excludeGroupId || a.group_id !== excludeGroupId)
            .map((a) => ({
              key: a.id,
              date: a.actual_date ?? a.plan_date,
              taskName: a.task_name,
              stageIndex: Number(a.stage_index),
              circles: cleanCircles(a.work_areas),
            })),
    },
  };
}

/**
 * Step 48: draw where a delivery's cut happened on its auto harvest row.
 * Only the circles change — tons/rai/date stay owned by the delivery.
 */
export async function saveDeliveryWorkAreas(
  deliveryId: string,
  subPlotId: string,
  circles: WorkCircle[],
  /** step 63: drawn area inside the plot (ไร่) → becomes the cut rai of that plot on the delivery */
  drawnRai?: number | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireSession();
  const supabase = await createClient();
  const rai = drawnRai && Number.isFinite(drawnRai) && drawnRai > 0 ? Math.round(drawnRai * 100) / 100 : null;
  let { error } = await supabase.rpc("set_delivery_work_areas", {
    p_delivery: deliveryId,
    p_sub_plot: subPlotId,
    p_circles: cleanCircles(circles),
    p_rai: rai,
  });
  // Before the step-63 SQL the function has no p_rai: save the shapes anyway.
  if (error && (error.code === "PGRST202" || error.code === "42883")) {
    ({ error } = await supabase.rpc("set_delivery_work_areas", { p_delivery: deliveryId, p_sub_plot: subPlotId, p_circles: cleanCircles(circles) }));
    if (!error) {
      revalidatePath("/activities");
      return { ok: false, error: "บันทึกรูปแล้ว แต่ไร่ยังไม่ขึ้น: ยังไม่ได้รัน SQL ขั้นที่ 63 (step63-drawn-cut-rai.sql)" };
    }
  }
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883")
      return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 48 (step48-delivery-work-areas.sql) ใน Supabase" };
    return { ok: false, error: thaiDbError(error) };
  }
  revalidatePath("/activities");
  revalidatePath("/map");
  revalidatePath("/plots", "layout");
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Step 48: photos of the cut on a delivery's auto harvest row (for reports). */
export async function saveDeliveryEvidence(
  deliveryId: string,
  evidence: { stage: "before" | "during" | "after" | "doc"; url: string }[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireSession();
  if (evidence.length > 20) return { ok: false, error: "แนบรูปได้ไม่เกิน 20 รูป" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_delivery_evidence", { p_delivery: deliveryId, p_evidence: evidence });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883")
      return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 48 (step48-delivery-work-areas.sql) ใน Supabase" };
    if (error.code === "42703") return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 29b (ช่องหลักฐานของกิจกรรม)" };
    return { ok: false, error: thaiDbError(error) };
  }
  revalidatePath("/activities");
  return { ok: true };
}

/** Step 48c: draw the area of a manual activity straight from the list (no need to open the form). */
export async function saveActivityWorkAreas(
  groupId: string,
  subPlotId: string,
  circles: WorkCircle[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_activity_work_areas", {
    p_group: groupId,
    p_areas: [{ sub_plot_id: subPlotId, circles: cleanCircles(circles) }],
  });
  if (error) return { ok: false, error: thaiDbError(error) };
  revalidatePath("/activities");
  revalidatePath("/map");
  return { ok: true };
}
