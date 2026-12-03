import { createClient } from "@/lib/supabase/server";
import { STAGES } from "@/lib/constants";
import { daysBetween, todayInBangkok } from "@/lib/format";
import type { Plant, Profile, SubPlotSummaryRow } from "@/lib/types";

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
}

export interface FormOptions {
  plants: { id: string; name: string }[];
  subPlots: { id: string; plantId: string; name: string }[];
}

export interface ActivitiesData {
  today: string;
  groups: PlantGroup[];
  activities: ActivityItem[];
  form: FormOptions;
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

  const [plantRes, subPlotRes, stageRes, activityRes, profileRes] = await Promise.all([
    supabase.from("v_plant_summary").select("plant_id, overhead_cost"),
    supabase.from("v_sub_plot_summary").select("*").order("name"),
    supabase.from("v_stage_progress").select("sub_plot_id, stage_index, stage_name, actual_percent, plan_percent, activity_count"),
    supabase
      .from("v_activity_variance")
      .select(
        "id, plant_id, sub_plot_id, stage_index, stage_name, task_name, plan_date, actual_date, plan_percent, actual_percent, status, photo_url, created_by, created_at, variance_percent, variance_days, variance_label",
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const firstError = plantRes.error ?? subPlotRes.error ?? stageRes.error ?? activityRes.error ?? profileRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลกิจกรรมไม่สำเร็จ: ${firstError.message}`);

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
      .map((s) => ({ id: s.sub_plot_id, plantId: s.plant_id, name: s.name })),
  };

  return { today, groups, activities, form };
}
