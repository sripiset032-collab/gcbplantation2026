import { createClient } from "@/lib/supabase/server";
import { STAGES } from "@/lib/constants";
import { daysBetween, todayInBangkok } from "@/lib/format";
import { loadCutCosts, type CutCostMap } from "@/lib/cut-cost";
import type { Plant, Profile, SubPlotSummaryRow } from "@/lib/types";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";

export interface StageProgress {
  index: number;
  name: string;
  actual: number;
  plan: number;
  count: number;
}

export type HarvestAlert =
  | { kind: "done"; date: string | null }
  | { kind: "upcoming" | "overdue"; date: string; days: number }
  | { kind: "none" };

export interface SubPlotProgress {
  id: string;
  plantId: string;
  name: string;
  cropType: string;
  areaRai: number;
  budget: number;
  totalCost: number;
  plantingDate: string | null;
  overallActual: number;
  overallPlan: number;
  variancePercent: number;
  varianceLabel: string;
  harvestNote: string | null;
  stages: StageProgress[];
  harvest: HarvestAlert;
  activityCount: number;
}

export interface PlantGroup {
  id: string;
  code: string;
  name: string;
  managerName: string | null;
  overheadCost: number;
  subPlots: SubPlotProgress[];
}

export interface ActivityItem {
  id: string;
  plantId: string;
  plantName: string;
  subPlotId: string;
  subPlotName: string;
  stageIndex: number;
  stageName: string;
  taskName: string;
  planDate: string | null;
  actualDate: string | null;
  planPercent: number;
  actualPercent: number;
  status: string;
  photoUrl: string | null;
  variancePercent: number;
  varianceDays: number | null;
  varianceLabel: string;
  createdBy: string | null;
  creatorName: string | null;
  createdAt: string;
  /** Step 20: rows saved together as one activity share a group id */
  groupId: string | null;
  /** Step 24b: harvest created automatically from this delivery (edit it there) */
  deliveryId: string | null;
  tons: number | null;
  planRai: number | null;
  actualRai: number | null;
  /** Area of the sub-plot (ไร่) */
  areaRai: number;
  /** Step 27: circles drawn on the map for this plot */
  workAreas: WorkCircle[] | null;
}

/** One activity as the user sees it: one or more sub-plots saved together */
export interface ActivityEntry {
  key: string;
  groupId: string | null;
  /** id of a pre-step-20 single row (no group id yet) */
  legacyId: string | null;
  /** Step 24b: set when the activity comes from a delivery (read-only here) */
  deliveryId: string | null;
  plantId: string;
  plantName: string;
  stageIndex: number;
  stageName: string;
  taskName: string;
  planDate: string | null;
  actualDate: string | null;
  status: string;
  photoUrl: string | null;
  createdBy: string | null;
  creatorName: string | null;
  createdAt: string;
  plots: ActivityItem[];
  /** % across all plots, weighted by area (ไร่) */
  planPercent: number;
  actualPercent: number;
  variancePercent: number;
  varianceLabel: string;
  totalArea: number;
  /** Sum of ไร่ actually done (falls back to % × area) */
  doneRai: number;
  /** null when no plot has tons */
  totalTons: number | null;
}

/** Step 24: one plot of one sale — the harvest record behind the yield (ตัน/ไร่) */
export interface CutLogRow {
  deliveryId: string;
  dnNumber: string;
  date: string;
  plantId: string;
  subPlotId: string;
  subPlotName: string;
  areaRai: number;
  tons: number;
  /** ไร่ที่ตัด (null = ไม่ได้ใส่ในการส่งมอบ) */
  rai: number | null;
}

export interface FormOptions {
  plants: { id: string; name: string }[];
  subPlots: { id: string; plantId: string; name: string; areaRai: number }[];
  /** Step 27 SQL has been run: activities can carry circles drawn on the map */
  workAreasReady?: boolean;
}

export interface ActivitiesData {
  today: string;
  groups: PlantGroup[];
  activities: ActivityItem[];
  entries: ActivityEntry[];
  form: FormOptions;
  /** Step 24: harvest progress from deliveries (newest first) */
  cutLog: CutLogRow[];
  /** ค่าตัด บาท/ตัน by date (step 20) */
  cutCosts: CutCostMap;
}

interface StageRow {
  sub_plot_id: string;
  stage_index: number;
  stage_name: string;
  actual_percent: number;
  plan_percent: number;
  activity_count: number;
}

interface ActivityRow {
  id: string;
  plant_id: string;
  sub_plot_id: string;
  stage_index: number;
  stage_name: string;
  task_name: string;
  plan_date: string | null;
  actual_date: string | null;
  plan_percent: number;
  actual_percent: number;
  status: string;
  photo_url: string | null;
  created_by: string | null;
  created_at: string;
  variance_percent: number;
  variance_days: number | null;
  variance_label: string;
  group_id?: string | null;
  delivery_id?: string | null;
  tons?: number | string | null;
  plan_rai?: number | string | null;
  actual_rai?: number | string | null;
}

const nullable = (v: unknown) => (v === null || v === undefined || v === "" ? null : n(v));

/** Same wording as SQL progress_variance_label (percent part) */
export function varianceLabelOf(percent: number): string {
  const num = Math.round(Math.abs(percent) * 10) / 10;
  if (percent > 0) return `เร็วกว่าแผน +${num}%`;
  if (percent < 0) return `ช้ากว่าแผน -${num}%`;
  return "ตรงตามแผน";
}

/** Weighted by area; plots without area count as 1 ไร่ so they still matter */
function weighted(items: ActivityItem[], pick: (a: ActivityItem) => number): number {
  const w = (a: ActivityItem) => (a.areaRai > 0 ? a.areaRai : 1);
  const total = items.reduce((s, a) => s + w(a), 0);
  return total > 0 ? Math.round((items.reduce((s, a) => s + pick(a) * w(a), 0) / total) * 100) / 100 : 0;
}

export function groupActivities(items: ActivityItem[]): ActivityEntry[] {
  const byKey = new Map<string, ActivityItem[]>();
  for (const a of items) {
    const key = a.groupId ?? a.id;
    const list = byKey.get(key);
    if (list) list.push(a);
    else byKey.set(key, [a]);
  }
  return [...byKey.entries()].map(([key, plots]) => {
    plots.sort((x, y) => x.subPlotName.localeCompare(y.subPlotName, "th"));
    const first = plots[0];
    const planPercent = weighted(plots, (a) => a.planPercent);
    const actualPercent = weighted(plots, (a) => a.actualPercent);
    const withTons = plots.filter((a) => a.tons !== null);
    const variancePercent = Math.round((actualPercent - planPercent) * 100) / 100;
    return {
      key,
      groupId: first.groupId,
      legacyId: first.groupId ? null : first.id,
      deliveryId: first.deliveryId,
      plantId: first.plantId,
      plantName: first.plantName,
      stageIndex: first.stageIndex,
      stageName: first.stageName,
      taskName: first.taskName,
      planDate: first.planDate,
      actualDate: first.actualDate,
      status: first.status,
      photoUrl: first.photoUrl,
      createdBy: first.createdBy,
      creatorName: first.creatorName,
      createdAt: plots.reduce((m, a) => (a.createdAt < m ? a.createdAt : m), first.createdAt),
      plots,
      planPercent,
      actualPercent,
      variancePercent,
      varianceLabel: plots.length === 1 ? first.varianceLabel : varianceLabelOf(variancePercent),
      totalArea: plots.reduce((s, a) => s + a.areaRai, 0),
      doneRai: plots.reduce((s, a) => s + (a.actualRai ?? (a.areaRai * a.actualPercent) / 100), 0),
      totalTons: withTons.length ? withTons.reduce((s, a) => s + (a.tons ?? 0), 0) : null,
    };
  });
}

/** Normalizes a date column to 'YYYY-MM-DD'. */
const day = (v: string | null) => (v ? v.slice(0, 10) : null);

const n = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};

function harvestAlert(stage: StageProgress | undefined, rows: ActivityRow[], today: string): HarvestAlert {
  const harvestRows = rows.filter((r) => r.stage_index === 3);
  if (stage && stage.actual >= 100) {
    const dates = harvestRows.map((r) => r.actual_date).filter((d): d is string => Boolean(d)).sort();
    return { kind: "done", date: dates.at(-1) ?? null };
  }
  const pending = harvestRows
    .filter((r) => r.status !== "เสร็จสิ้น" && r.plan_date)
    .map((r) => r.plan_date as string)
    .sort();
  const date = pending[0] ?? harvestRows.map((r) => r.plan_date).filter((d): d is string => Boolean(d)).sort().at(-1);
  if (!date) return { kind: "none" };
  const days = daysBetween(today, date);
  return { kind: days < 0 ? "overdue" : "upcoming", date, days };
}

export async function loadActivities(options: {
  plants: Plant[];
  selectedPlant: Plant | null;
  profile: Profile;
}): Promise<ActivitiesData> {
  const { plants, selectedPlant, profile } = options;
  const supabase = await createClient();

  const [plantRes, subPlotRes, stageRes, activityRes, profileRes, cut, areaRes] = await Promise.all([
    supabase.from("v_plant_summary").select("plant_id, overhead_cost"),
    supabase.from("v_sub_plot_summary").select("*").order("name"),
    supabase.from("v_stage_progress").select("sub_plot_id, stage_index, stage_name, actual_percent, plan_percent, activity_count"),
    supabase
      .from("v_activity_variance")
      // "*" so this still works before the step-20 SQL adds group_id / tons / rai
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("profiles").select("id, full_name"),
    loadCutCosts(supabase),
    // Step 27 (separate query: the view above was created before the column existed)
    supabase.from("activities").select("id, work_areas").not("work_areas", "is", null).limit(2000),
  ]);
  const workAreasReady = !areaRes.error;
  const workAreasById = new Map((areaRes.data ?? []).map((r) => [r.id as string, cleanCircles(r.work_areas)]));

  const firstError = plantRes.error ?? subPlotRes.error ?? stageRes.error ?? activityRes.error ?? profileRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลกิจกรรมไม่สำเร็จ: ${firstError.message}`);
  const cutLogPromise = loadCutLog(supabase, selectedPlant?.id ?? null, subPlotRes.data ?? []);

  const today = todayInBangkok();
  const overhead = new Map((plantRes.data ?? []).map((p) => [p.plant_id as string, n(p.overhead_cost)]));
  const names = new Map((profileRes.data ?? []).map((p) => [p.id as string, (p.full_name as string) || null]));
  const subPlotRows = (subPlotRes.data ?? []) as SubPlotSummaryRow[];
  const stageRows = (stageRes.data ?? []) as StageRow[];
  const activityRows = (activityRes.data ?? []) as ActivityRow[];

  const inScope = (plantId: string) => !selectedPlant || plantId === selectedPlant.id;
  const plantById = new Map(plants.map((p) => [p.id, p]));
  const subPlotById = new Map(subPlotRows.map((s) => [s.sub_plot_id, s]));

  const groups: PlantGroup[] = plants
    .filter((p) => inScope(p.id))
    .map((plant) => ({
      id: plant.id,
      code: plant.code,
      name: plant.name,
      managerName: plant.manager_name,
      overheadCost: overhead.get(plant.id) ?? 0,
      subPlots: subPlotRows
        .filter((s) => s.plant_id === plant.id)
        .map((s) => {
          const stages: StageProgress[] = STAGES.map((name, index) => {
            const row = stageRows.find((r) => r.sub_plot_id === s.sub_plot_id && r.stage_index === index);
            return {
              index,
              name,
              actual: n(row?.actual_percent),
              plan: n(row?.plan_percent),
              count: n(row?.activity_count),
            };
          });
          const rows = activityRows.filter((a) => a.sub_plot_id === s.sub_plot_id);
          return {
            id: s.sub_plot_id,
            plantId: s.plant_id,
            name: s.name,
            cropType: s.crop_type,
            areaRai: n(s.area_rai),
            budget: n(s.budget),
            totalCost: n(s.total_cost),
            plantingDate: day(s.planting_date),
            overallActual: n(s.overall_actual_percent),
            overallPlan: n(s.overall_plan_percent),
            variancePercent: n(s.variance_percent),
            varianceLabel: s.variance_label,
            harvestNote: s.harvest_status_note,
            stages,
            harvest: harvestAlert(stages[3], rows, today),
            activityCount: stages.reduce((acc, st) => acc + st.count, 0),
          };
        }),
    }));

  const activities: ActivityItem[] = activityRows
    .filter((a) => inScope(a.plant_id))
    .map((a) => ({
      id: a.id,
      plantId: a.plant_id,
      plantName: plantById.get(a.plant_id)?.name ?? "",
      subPlotId: a.sub_plot_id,
      subPlotName: subPlotById.get(a.sub_plot_id)?.name ?? "",
      stageIndex: n(a.stage_index),
      stageName: a.stage_name,
      taskName: a.task_name,
      planDate: day(a.plan_date),
      actualDate: day(a.actual_date),
      planPercent: n(a.plan_percent),
      actualPercent: n(a.actual_percent),
      status: a.status,
      photoUrl: a.photo_url,
      variancePercent: n(a.variance_percent),
      varianceDays: a.variance_days === null ? null : n(a.variance_days),
      varianceLabel: a.variance_label,
      createdBy: a.created_by,
      creatorName: a.created_by ? (names.get(a.created_by) ?? null) : null,
      createdAt: a.created_at,
      groupId: a.group_id ?? null,
      deliveryId: a.delivery_id ?? null,
      tons: nullable(a.tons),
      planRai: nullable(a.plan_rai),
      actualRai: nullable(a.actual_rai),
      areaRai: n(subPlotById.get(a.sub_plot_id)?.area_rai),
      workAreas: workAreasById.get(a.id) ?? null,
    }));

  // Staff tied to one plant can only log activities there (matches RLS)
  const writablePlants =
    profile.role === "staff" && profile.assigned_plant_id
      ? plants.filter((p) => p.id === profile.assigned_plant_id)
      : plants;

  const form: FormOptions = {
    plants: writablePlants.map((p) => ({ id: p.id, name: p.name })),
    subPlots: subPlotRows
      .filter((s) => writablePlants.some((p) => p.id === s.plant_id))
      .map((s) => ({ id: s.sub_plot_id, plantId: s.plant_id, name: s.name, areaRai: n(s.area_rai) })),
    workAreasReady,
  };

  const entries = groupActivities(activities).sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return { today, groups, activities, entries, form, cutCosts: cut.days, cutLog: await cutLogPromise };
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Step 24: deliveries (and their per-plot split) as harvest rows: date · plot · tons · ไร่ที่ตัด */
async function loadCutLog(supabase: Supa, plantId: string | null, subPlots: { sub_plot_id?: string; name?: string; area_rai?: unknown }[]): Promise<CutLogRow[]> {
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  let q = supabase.from("deliveries").select("*").gte("delivery_date", since).order("delivery_date", { ascending: false }).limit(3000);
  if (plantId) q = q.eq("plant_id", plantId);
  const [delRes, splitRes] = await Promise.all([q, supabase.from("delivery_plots").select("*")]);
  if (delRes.error) return [];
  const plot = new Map(subPlots.map((s) => [String(s.sub_plot_id), { name: String(s.name ?? ""), area: n(s.area_rai) }]));
  const splits = new Map<string, { sub_plot_id: string; tons: unknown; rai?: unknown }[]>();
  for (const r of (splitRes.error ? [] : (splitRes.data ?? [])) as { delivery_id: string; sub_plot_id: string; tons: unknown; rai?: unknown }[]) {
    const list = splits.get(r.delivery_id) ?? [];
    list.push(r);
    splits.set(r.delivery_id, list);
  }
  const rows: CutLogRow[] = [];
  for (const d of (delRes.data ?? []) as Record<string, unknown>[]) {
    const id = String(d.id);
    const parts = splits.get(id) ?? [{ sub_plot_id: String(d.sub_plot_id), tons: d.net_weight_tons, rai: d.cut_rai }];
    for (const p of parts) {
      const info = plot.get(p.sub_plot_id);
      rows.push({
        deliveryId: id,
        dnNumber: String(d.dn_number ?? ""),
        date: String(d.delivery_date ?? "").slice(0, 10),
        plantId: String(d.plant_id),
        subPlotId: p.sub_plot_id,
        subPlotName: info?.name ?? "",
        areaRai: info?.area ?? 0,
        tons: n(p.tons),
        rai: p.rai === null || p.rai === undefined || p.rai === "" ? null : n(p.rai),
      });
    }
  }
  return rows;
}
