import { createClient } from "@/lib/supabase/server";
import { AREA_STAGES } from "@/lib/constants";
import { daysBetween, todayInBangkok } from "@/lib/format";
import { loadCutCosts, type CutCostMap } from "@/lib/cut-cost";
import type { Plant, Profile, SubPlotSummaryRow } from "@/lib/types";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";
import { loadCropTasks } from "@/lib/crop-tasks";
import { parseAllocation } from "@/lib/fuel";
import { parsePlotSplit } from "@/lib/expense-split";
import { canLogWork, writablePlantIdsOf } from "@/lib/roles";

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

/** Step 29b: รายละเอียดกิจกรรม (ค่าเดียวกันทุกแปลงของกิจกรรมเดียวกัน) */
export interface ActivityDetails {
  responsibleName: string | null;
  contractor: string | null;
  planEndDate: string | null;
  actualEndDate: string | null;
  laborCount: number | null;
  laborHours: number | null;
  machineName: string | null;
  machineHours: number | null;
  fuelLiters: number | null;
  waterM3: number | null;
  pumpHours: number | null;
  fertilizerType: string | null;
  fertilizerKg: number | null;
  resultNote: string | null;
  issueNote: string | null;
  evidence: { stage: EvidenceStage; url: string }[];
  statusHold: "ระงับชั่วคราว" | "ยกเลิก" | null;
}
export type EvidenceStage = "before" | "during" | "after" | "doc";

/** Step 29b: เป้าหมาย/เกณฑ์ที่ผู้บริหารตั้งต่อ Plant */
export interface OperationTargets {
  plantId: string;
  targetYieldTonRai: number | null;
  cutsPerYear: number | null;
  irrigationEveryDays: number | null;
  waterM3PerRai: number | null;
  waterTolerancePct: number | null;
  targetCostPerRai: number | null;
  targetCostPerTon: number | null;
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
  /** Step 65: ใบขายไม่ได้แยกตันรายแปลง ค่านี้ระบบแบ่งให้ */
  tonsEstimated: boolean;
  planRai: number | null;
  actualRai: number | null;
  /** Area of the sub-plot (ไร่) */
  areaRai: number;
  /** Step 27: circles drawn on the map for this plot */
  workAreas: WorkCircle[] | null;
  /** Step 29b */
  details: ActivityDetails | null;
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
  /** Step 29b: รายละเอียด (จากแถวแรกของกิจกรรม) */
  details: ActivityDetails | null;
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
  /** Step 65: ตันของแปลงนี้ระบบประมาณให้ (ยอดรวมใบขายเป็นของจริง) */
  tonsEstimated: boolean;
  /** ไร่ที่ตัด (null = ไม่ได้ใส่ในการส่งมอบ) */
  rai: number | null;
  /** Step 29: ลูกค้า (แสดงในตารางเก็บเกี่ยว) */
  customer: string;
}

/** Step 29: ค่าใช้จ่ายที่ใช้ในแท็บต้นทุน (อ่านอย่างเดียว ตามสิทธิ์ RLS เดิม) */
export interface ActivityExpense {
  id: string;
  date: string;
  plantId: string;
  /** null = ส่วนกลาง Plant */
  subPlotId: string | null;
  stageName: string | null;
  category: string;
  amount: number;
  /** ค่าหญ้าอัตโนมัติจากใบส่งมอบ (ต้นทุนซื้อหญ้า ไม่ใช่ค่ากิจกรรม) */
  deliveryId: string | null;
  /** แบ่งหลายแปลง: สัดส่วนของแต่ละแปลง (รวม = 1) */
  split: { subPlotId: string; share: number }[] | null;
  /** ค่าน้ำมันที่แบ่งให้เครื่องสูบน้ำ/ปั๊มน้ำ */
  pumpFuel: number;
  /** ค่าน้ำมันที่แบ่งให้เครื่องจักรทั้งหมด (รายเครื่อง) */
  fuelByMachine: { machine: string; amount: number }[];
}

/** Step 29: งานตามปฏิทินงานแปลง (/tasks) ที่ยังไม่เสร็จ — มีวันครบกำหนดจริง */
export interface CalendarTask {
  key: string;
  name: string;
  plantId: string;
  subPlotId: string;
  subPlotName: string;
  dueDate: string;
  windowEnd: string;
  daysToDue: number;
  status: "due" | "overdue" | "upcoming";
}

export interface FormOptions {
  plants: { id: string; name: string }[];
  subPlots: { id: string; plantId: string; name: string; areaRai: number }[];
  /** Step 27 SQL has been run: activities can carry circles drawn on the map */
  workAreasReady?: boolean;
  /** Step 29b SQL has been run: รายละเอียด/ทรัพยากร/หลักฐาน/ผูกค่าใช้จ่าย */
  detailsReady?: boolean;
  /** ชื่อเครื่องจักร (จากตั้งค่าน้ำมันเดิม) */
  machines?: string[];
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
  /** Step 29 */
  expenses: ActivityExpense[];
  /** false = อ่านค่าใช้จ่ายไม่ได้ (ไม่มีสิทธิ์/ผิดพลาด) */
  expensesReady: boolean;
  calendarTasks: CalendarTask[];
  /** วันตัดล่าสุดของแต่ละแปลง (ถ้ามีคอลัมน์ last_cut_date) */
  lastCutDates: Record<string, string>;
  /** Step 29b: บิลที่ผูกกับกิจกรรม: expense id → group key */
  expenseLinks: Record<string, string>;
  linksReady: boolean;
  targets: OperationTargets[];
  targetsReady: boolean;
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
      details: plots.find((a) => a.details)?.details ?? null,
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
  const today = todayInBangkok();

  // Speed-up: everything that does not depend on another query starts at once
  // (was 4 rounds one after another).
  // Promise.resolve: a Supabase query only starts once something awaits it
  const detailPromise = Promise.resolve(
    supabase
      .from("activities")
      .select("id, " + DETAIL_COLUMNS.join(", "))
      .order("created_at", { ascending: false })
      .limit(1000),
  );
  const machinesPromise = loadMachineNames(supabase);
  const cutRawPromise = loadCutLogRaw(supabase, selectedPlant?.id ?? null);
  const laterPromise = Promise.all([
    loadActivityExpenses(supabase, selectedPlant?.id ?? null),
    loadCropTasks(supabase, { today, plantId: selectedPlant?.id ?? null }).catch(() => null),
    supabase.from("activity_expense_links").select("expense_id, activity_group_id").limit(5000),
    supabase.from("operation_targets").select("*"),
  ]);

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
  // Step 29b (separate query: the view predates these columns; error = SQL not run yet)
  const detailRes = await detailPromise;
  const detailsReady = !detailRes.error;
  const detailsById = new Map(
    ((detailRes.data ?? []) as unknown as Record<string, unknown>[]).map((r) => [String(r.id), parseDetails(r)] as const).filter(([, d]) => d !== null),
  );
  const workAreasReady = !areaRes.error;
  const workAreasById = new Map((areaRes.data ?? []).map((r) => [r.id as string, cleanCircles(r.work_areas)]));

  const firstError = plantRes.error ?? subPlotRes.error ?? stageRes.error ?? activityRes.error ?? profileRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลกิจกรรมไม่สำเร็จ: ${firstError.message}`);
  // Step 65: "delivery|plot" ที่ตันเป็นค่าประมาณ
  const cutRaw = await cutRawPromise;
  const estimated = new Set(
    ((cutRaw.splitRes.data ?? []) as { delivery_id: string; sub_plot_id: string; tons_estimated?: boolean }[])
      .filter((r) => r.tons_estimated)
      .map((r) => `${r.delivery_id}|${r.sub_plot_id}`),
  );
  const cutLogPromise = cutRawPromise.then((raw) => buildCutLog(raw, subPlotRes.data ?? []));

  const overhead = new Map((plantRes.data ?? []).map((p) => [p.plant_id as string, n(p.overhead_cost)]));
  const names = new Map((profileRes.data ?? []).map((p) => [p.id as string, (p.full_name as string) || null]));
  const subPlotRows = (subPlotRes.data ?? []) as SubPlotSummaryRow[];
  const stageRows = (stageRes.data ?? []) as StageRow[];
  const activityRows = (activityRes.data ?? []) as ActivityRow[];

  const inScope = (plantId: string) => !selectedPlant || plantId === selectedPlant.id;
  const plantById = new Map(plants.map((p) => [p.id, p]));
  const subPlotById = new Map(subPlotRows.map((s) => [s.sub_plot_id, s]));
  const stageByKey = new Map(stageRows.map((r) => [`${r.sub_plot_id}|${r.stage_index}`, r]));
  const activitiesByPlot = new Map<string, ActivityRow[]>();
  for (const a of activityRows) {
    const list = activitiesByPlot.get(a.sub_plot_id);
    if (list) list.push(a);
    else activitiesByPlot.set(a.sub_plot_id, [a]);
  }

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
          const stages: StageProgress[] = AREA_STAGES.map((name, index) => {
            const row = stageByKey.get(`${s.sub_plot_id}|${index}`);
            return {
              index,
              name,
              actual: n(row?.actual_percent),
              plan: n(row?.plan_percent),
              count: n(row?.activity_count),
            };
          });
          const rows = activitiesByPlot.get(s.sub_plot_id) ?? [];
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
            // ขั้นที่ 6 (งานซ่อม) ไม่อยู่ใน v_stage_progress จึงนับจากแถวกิจกรรม
            activityCount: stages.reduce((acc, st) => acc + st.count, 0) + rows.filter((r) => n(r.stage_index) === AREA_STAGES.length).length,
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
      tonsEstimated: estimated.has(`${a.delivery_id}|${a.sub_plot_id}`),
      planRai: nullable(a.plan_rai),
      actualRai: nullable(a.actual_rai),
      areaRai: n(subPlotById.get(a.sub_plot_id)?.area_rai),
      workAreas: workAreasById.get(a.id) ?? null,
      details: detailsById.get(a.id) ?? null,
    }));

  // Staff tied to one plant can only log activities there (matches RLS)
  // Step 43: ตรงกับสิทธิ์ในฐานข้อมูล (ผู้บริหาร/ฝ่ายบัญชี = บันทึกไม่ได้)
  const writableIds = new Set(canLogWork(profile.role) ? writablePlantIdsOf(profile, plants) : []);
  const writablePlants = plants.filter((p) => writableIds.has(p.id));

  const form: FormOptions = {
    plants: writablePlants.map((p) => ({ id: p.id, name: p.name })),
    subPlots: subPlotRows
      .filter((s) => writablePlants.some((p) => p.id === s.plant_id))
      .map((s) => ({ id: s.sub_plot_id, plantId: s.plant_id, name: s.name, areaRai: n(s.area_rai) })),
    workAreasReady,
    detailsReady,
    machines: await machinesPromise,
  };

  const entries = groupActivities(activities).sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  const [cutLog, [expensesRes, calendar, linkRes, targetRes]] = await Promise.all([cutLogPromise, laterPromise]);
  const expenseLinks: Record<string, string> = {};
  for (const r of (linkRes.error ? [] : (linkRes.data ?? [])) as { expense_id: string; activity_group_id: string }[]) expenseLinks[r.expense_id] = r.activity_group_id;
  const targets: OperationTargets[] = ((targetRes.error ? [] : (targetRes.data ?? [])) as Record<string, unknown>[]).map((r) => ({
    plantId: String(r.plant_id),
    targetYieldTonRai: nullable(r.target_yield_ton_rai),
    cutsPerYear: nullable(r.cuts_per_year),
    irrigationEveryDays: nullable(r.irrigation_every_days),
    waterM3PerRai: nullable(r.water_m3_per_rai),
    waterTolerancePct: nullable(r.water_tolerance_pct),
    targetCostPerRai: nullable(r.target_cost_per_rai),
    targetCostPerTon: nullable(r.target_cost_per_ton),
  }));
  const calendarTasks: CalendarTask[] = (calendar?.tasks ?? [])
    .filter((t) => t.status !== "done" && t.daysToDue <= 30)
    .map((t) => ({
      key: t.key,
      name: t.template.name,
      plantId: t.subPlot.plantId,
      subPlotId: t.subPlot.id,
      subPlotName: t.subPlot.name,
      dueDate: t.dueDate,
      windowEnd: t.windowEnd,
      daysToDue: t.daysToDue,
      status: t.status as CalendarTask["status"],
    }));
  const lastCutDates: Record<string, string> = {};
  for (const sp of calendar?.subPlots ?? []) if (sp.lastCutDate) lastCutDates[sp.id] = sp.lastCutDate;
  return {
    today,
    groups,
    activities,
    entries,
    form,
    cutCosts: cut.days,
    cutLog,
    expenses: expensesRes.rows,
    expensesReady: expensesRes.ok,
    calendarTasks,
    lastCutDates,
    expenseLinks,
    linksReady: !linkRes.error,
    targets,
    targetsReady: !targetRes.error,
  };
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Step 24: deliveries (and their per-plot split) as harvest rows: date · plot · tons · ไร่ที่ตัด */
async function loadCutLogRaw(supabase: Supa, plantId: string | null) {
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  let q = supabase.from("deliveries").select("*").gte("delivery_date", since).order("delivery_date", { ascending: false }).limit(3000);
  if (plantId) q = q.eq("plant_id", plantId);
  const [delRes, splitRes] = await Promise.all([q, supabase.from("delivery_plots").select("*").limit(20000)]);
  return { delRes, splitRes };
}

function buildCutLog(
  { delRes, splitRes }: Awaited<ReturnType<typeof loadCutLogRaw>>,
  subPlots: { sub_plot_id?: string; name?: string; area_rai?: unknown }[],
): CutLogRow[] {
  if (delRes.error) return [];
  const plot = new Map(subPlots.map((s) => [String(s.sub_plot_id), { name: String(s.name ?? ""), area: n(s.area_rai) }]));
  const splits = new Map<string, { sub_plot_id: string; tons: unknown; tons_estimated?: boolean; rai?: unknown }[]>();
  for (const r of (splitRes.error ? [] : (splitRes.data ?? [])) as { delivery_id: string; sub_plot_id: string; tons: unknown; tons_estimated?: boolean; rai?: unknown }[]) {
    const list = splits.get(r.delivery_id) ?? [];
    list.push(r);
    splits.set(r.delivery_id, list);
  }
  const rows: CutLogRow[] = [];
  for (const d of (delRes.data ?? []) as Record<string, unknown>[]) {
    const id = String(d.id);
    const parts = splits.get(id) ?? [{ sub_plot_id: String(d.sub_plot_id), tons: d.net_weight_tons, tons_estimated: false, rai: d.cut_rai }];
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
        tonsEstimated: Boolean(p.tons_estimated),
        rai: p.rai === null || p.rai === undefined || p.rai === "" ? null : n(p.rai),
        customer: String(d.customer_name ?? ""),
      });
    }
  }
  return rows;
}

const PUMP_RE = /ปั๊ม|ปั้ม|สูบน้ำ|pump/i;

/** Step 29: ค่าใช้จ่าย 400 วันล่าสุด (select "*" ให้ทำงานได้แม้ยังไม่ได้รัน SQL บางขั้น) */
async function loadActivityExpenses(supabase: Supa, plantId: string | null): Promise<{ ok: boolean; rows: ActivityExpense[] }> {
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  let q = supabase.from("expenses").select("*").gte("expense_date", since).order("expense_date", { ascending: false }).limit(5000);
  if (plantId) q = q.eq("plant_id", plantId);
  const { data, error } = await q;
  if (error) return { ok: false, rows: [] };
  return {
    ok: true,
    rows: ((data ?? []) as Record<string, unknown>[]).map((r) => {
      const alloc = parseAllocation(r.fuel_allocation);
      const split = parsePlotSplit(r.plot_split);
      return {
        id: String(r.id),
        date: String(r.expense_date ?? "").slice(0, 10),
        plantId: String(r.plant_id),
        subPlotId: (r.sub_plot_id as string | null) ?? null,
        stageName: (r.stage_name as string | null) ?? null,
        category: String(r.category ?? ""),
        amount: n(r.amount),
        deliveryId: (r.delivery_id as string | null) ?? null,
        split: split ? split.plots.map((p) => ({ subPlotId: p.sub_plot_id, share: p.share })) : null,
        pumpFuel: alloc.filter((a) => PUMP_RE.test(a.machine)).reduce((s, a) => s + a.amount, 0),
        fuelByMachine: alloc.map((a) => ({ machine: a.machine, amount: a.amount })),
      };
    }),
  };
}

/** Step 29b columns read from public.activities */
const DETAIL_COLUMNS = [
  "responsible_name", "contractor", "plan_end_date", "actual_end_date", "labor_count", "labor_hours", "machine_name", "machine_hours",
  "fuel_liters", "water_m3", "pump_hours", "fertilizer_type", "fertilizer_kg", "result_note", "issue_note", "evidence", "status_hold",
];

const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function parseDetails(r: Record<string, unknown>): ActivityDetails | null {
  const ev = Array.isArray(r.evidence)
    ? (r.evidence as { stage?: unknown; url?: unknown }[])
        .filter((e) => typeof e?.url === "string" && ["before", "during", "after", "doc"].includes(String(e.stage)))
        .map((e) => ({ stage: e.stage as EvidenceStage, url: String(e.url) }))
    : [];
  const d: ActivityDetails = {
    responsibleName: txt(r.responsible_name),
    contractor: txt(r.contractor),
    planEndDate: day((r.plan_end_date as string | null) ?? null),
    actualEndDate: day((r.actual_end_date as string | null) ?? null),
    laborCount: nullable(r.labor_count),
    laborHours: nullable(r.labor_hours),
    machineName: txt(r.machine_name),
    machineHours: nullable(r.machine_hours),
    fuelLiters: nullable(r.fuel_liters),
    waterM3: nullable(r.water_m3),
    pumpHours: nullable(r.pump_hours),
    fertilizerType: txt(r.fertilizer_type),
    fertilizerKg: nullable(r.fertilizer_kg),
    resultNote: txt(r.result_note),
    issueNote: txt(r.issue_note),
    evidence: ev,
    statusHold: r.status_hold === "ระงับชั่วคราว" || r.status_hold === "ยกเลิก" ? r.status_hold : null,
  };
  const empty = Object.entries(d).every(([k, v]) => (k === "evidence" ? ev.length === 0 : v === null));
  return empty ? null : d;
}

async function loadMachineNames(supabase: Supa): Promise<string[]> {
  const { data, error } = await supabase.from("fuel_machines").select("*").order("sort_order");
  if (error || !data?.length) return [];
  return (data as { name: string; active?: boolean }[]).filter((m) => m.active !== false).map((m) => m.name);
}
