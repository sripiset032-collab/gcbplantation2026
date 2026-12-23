import type { Metadata } from "next";
import { requireWorkPages } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { canDrawPlots } from "@/lib/roles";
import { ndviConfigured } from "@/lib/ndvi-server";
import { computeMoisture, parseSeries } from "@/lib/soil-moisture";
import type { PolygonGeometry } from "@/lib/geo";
import { MoistureView, type MoisturePlot } from "@/components/map/moisture-view";

export const metadata: Metadata = { title: "ความชื้นดินจากดาวเทียม" };

/** Step 59: relative soil moisture per plot from Sentinel-1 radar (map + list, driest first). */
export default async function MoisturePage({ searchParams }: { searchParams: Promise<{ plant?: string | string[] }> }) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireWorkPages(), getPlants()]);
  const selected = resolvePlant(plants, plantParam);
  const scope = selected ? [selected] : plants;
  const plantIds = scope.map((p) => p.id);
  const supabase = await createClient();
  const today = todayInBangkok();

  const [plotsRes, moistRes, sceneRes] = await Promise.all([
    // select("*") so the page still opens when an optional column is missing
    supabase.from("sub_plots").select("*").in("plant_id", plantIds).not("boundary", "is", null).order("name").limit(1000),
    supabase.from("soil_moisture_plots").select("sub_plot_id, series, updated_at").in("plant_id", plantIds).limit(1000),
    Promise.all(
      plantIds.map((id) =>
        supabase.from("ndvi_scenes").select("id").eq("plant_id", id).order("scene_date", { ascending: false }).limit(1),
      ),
    ),
  ]);
  if (plotsRes.error) throw new Error(`โหลดแปลงย่อยไม่สำเร็จ: ${plotsRes.error.message}`);

  const sceneIds = sceneRes.map((r) => r.data?.[0]?.id as string | undefined).filter((x): x is string => !!x);
  const ndvi = new Map<string, number>();
  if (sceneIds.length) {
    const { data } = await supabase.from("ndvi_plot_stats").select("sub_plot_id, mean_ndvi").in("scene_id", sceneIds).limit(1000);
    for (const r of data ?? []) if (r.mean_ndvi != null) ndvi.set(r.sub_plot_id as string, Number(r.mean_ndvi));
  }

  const stored = new Map((moistRes.data ?? []).map((r) => [r.sub_plot_id as string, r]));
  const plantName = new Map(plants.map((p) => [p.id, p.source || p.name]));
  const plots: MoisturePlot[] = (plotsRes.data ?? []).map((r) => {
    const lastCutDate = (r.last_cut_date as string | null | undefined) ?? null;
    const st = stored.get(r.id as string);
    return {
      id: r.id as string,
      name: r.name as string,
      plantName: plantName.get(r.plant_id as string) ?? "",
      areaRai: Number(r.area_rai ?? r.boundary_area_rai ?? 0),
      boundary: r.boundary as PolygonGeometry,
      lastCutDate,
      moisture: st ? computeMoisture(parseSeries(st.series), { today, lastCutDate, ndvi: ndvi.get(r.id as string) ?? null }) : null,
    };
  });
  const drawn = new Set((plotsRes.data ?? []).map((r) => r.plant_id as string));

  return (
    <MoistureView
      key={selected?.id ?? "all"}
      ready={!moistRes.error}
      configured={ndviConfigured()}
      canRefresh={canDrawPlots(session.profile.role)}
      scopeName={selected ? selected.source || selected.name : "ทุก Plant"}
      plants={scope.filter((p) => drawn.has(p.id)).map((p) => ({ id: p.id, name: p.source || p.name }))}
      plots={plots}
    />
  );
}
