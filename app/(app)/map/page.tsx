import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { MapLoader } from "@/components/map/map-loader";
import type { MapPlot } from "@/components/map/types";
import type { PolygonGeometry } from "@/lib/geo";
import { ndviConfigured } from "@/lib/ndvi-server";

export const metadata: Metadata = { title: "แผนที่แปลง" };

interface SubPlotRow {
  id: string;
  plant_id: string;
  name: string;
  crop_type: string | null;
  area_rai: number | string | null;
  planting_date: string | null;
  last_cut_date?: string | null;
  boundary?: PolygonGeometry | null;
  boundary_area_rai?: number | string | null;
  boundary_updated_at?: string | null;
}

export default async function MapPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[]; focus?: string | string[] }>;
}) {
  const [{ plant: plantParam, focus }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const supabase = await createClient();

  // select("*") so the page still opens before the step-21 SQL has been run.
  let query = supabase.from("sub_plots").select("*").order("name");
  if (selectedPlant) query = query.eq("plant_id", selectedPlant.id);
  const { data, error } = await query;
  if (error) throw new Error(`โหลดแปลงย่อยไม่สำเร็จ: ${error.message}`);
  const rows = (data ?? []) as SubPlotRow[];

  const plantName = new Map(plants.map((p) => [p.id, p.source || p.name]));
  const ready = rows.length === 0 || rows.some((r) => "boundary" in r);

  const plots: MapPlot[] = rows.map((r) => ({
    id: r.id,
    plantId: r.plant_id,
    plantName: plantName.get(r.plant_id) ?? "",
    name: r.name,
    cropType: r.crop_type ?? "",
    areaRai: Number(r.area_rai ?? 0),
    plantingDate: r.planting_date,
    lastCutDate: r.last_cut_date ?? null,
    boundary: r.boundary ?? null,
    boundaryAreaRai: r.boundary_area_rai == null ? null : Number(r.boundary_area_rai),
    boundaryUpdatedAt: r.boundary_updated_at ?? null,
  }));

  const role = session.profile.role;
  const plantIds = selectedPlant ? [selectedPlant.id] : plants.map((p) => p.id);

  // Step-22 data (growth layers). Small lists only; images and points load on demand.
  const [scenesRes, surveysRes] = await Promise.all([
    supabase
      .from("ndvi_scenes")
      .select("id, plant_id, scene_date, valid_ratio")
      .in("plant_id", plantIds)
      .order("scene_date", { ascending: false })
      .limit(200),
    supabase.from("height_surveys").select("sub_plot_id, survey_date").in("plant_id", plantIds).limit(5000),
  ]);
  const growthReady = !scenesRes.error && !surveysRes.error;
  const surveySummary: Record<string, { lastDate: string; rounds: number }> = {};
  for (const s of surveysRes.data ?? []) {
    const cur = surveySummary[s.sub_plot_id];
    surveySummary[s.sub_plot_id] = {
      lastDate: !cur || s.survey_date > cur.lastDate ? s.survey_date : cur.lastDate,
      rounds: (cur?.rounds ?? 0) + 1,
    };
  }
  const drawnPlantIds = new Set(plots.filter((p) => p.boundary).map((p) => p.plantId));
  const { assigned_plant_id } = session.profile;
  const writablePlantIds =
    role === "staff" && assigned_plant_id ? [assigned_plant_id] : plants.map((p) => p.id);

  return (
    <MapLoader
      plots={plots}
      scopeName={selectedPlant ? selectedPlant.source || selectedPlant.name : "ทุก Source"}
      canEdit={role === "owner" || role === "admin"}
      ready={ready}
      today={todayInBangkok()}
      growthReady={growthReady}
      ndviConfigured={ndviConfigured()}
      ndviScenes={(scenesRes.data ?? []).map((s) => ({
        id: s.id,
        plantId: s.plant_id,
        date: s.scene_date,
        validRatio: s.valid_ratio == null ? null : Number(s.valid_ratio),
      }))}
      ndviPlants={plants
        .filter((p) => drawnPlantIds.has(p.id))
        .map((p) => ({ id: p.id, name: p.source || p.name }))}
      surveySummary={surveySummary}
      writablePlantIds={writablePlantIds}
      focusId={typeof focus === "string" ? focus : null}
    />
  );
}
