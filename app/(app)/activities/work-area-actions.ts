"use server";

import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";
import type { PolygonGeometry } from "@/lib/geo";

export interface WorkMapData {
  plot: { id: string; name: string; areaRai: number; boundary: PolygonGeometry | null };
  /** other plots of the same Plant (outlines for orientation) */
  neighbours: { id: string; name: string; boundary: PolygonGeometry }[];
  /** earlier activities on this plot that have circles (last 120 days) */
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

  const since = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
  const [nbRes, actRes] = await Promise.all([
    supabase.from("sub_plots").select("*").eq("plant_id", sp.plant_id),
    supabase
      .from("activities")
      .select("id, group_id, task_name, stage_index, actual_date, plan_date, work_areas")
      .eq("sub_plot_id", subPlotId)
      .not("work_areas", "is", null)
      .or(`actual_date.gte.${since},actual_date.is.null`)
      .order("actual_date", { ascending: false })
      .limit(50),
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
