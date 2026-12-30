import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePlotSplit } from "@/lib/expense-split";
import { loadCropTasks, type ScheduledTask } from "@/lib/crop-tasks";
import { emptyBreakdown, heightClass, type ClassBreakdown } from "@/lib/growth";
import { plotGroupOf } from "@/lib/plot-links";
import type { PolygonGeometry } from "@/lib/geo";
import { cleanCircles, workTypeOf, type WorkCircle } from "@/lib/work-areas";
import type { Plant } from "@/lib/types";

/**
 * Everything recorded about one sub-plot (or every sub-plot of a main plot, e.g. A1)
 * for the plot detail pages (step 23). Each section survives a missing table, so the
 * page also opens on a database where an older step's SQL hasn't been run.
 */

export interface PlotInfo {
  id: string;
  name: string;
  group: string | null;
  cropType: string;
  areaRai: number;
  budget: number;
  targetTons: number;
  targetRevenue: number;
  plantingDate: string | null;
  lastCutDate: string | null;
  /** step 36: rai planted (null = whole area or SQL not run) */
  plantedRai: number | null;
  /** step 36: latest cut that completed the planted area, and the round in progress */
  lastFullCut: string | null;
  cutProgress: { rai: number; target: number; since: string } | null;
  note: string | null;
  boundary: PolygonGeometry | null;
  boundaryAreaRai: number | null;
  boundaryUpdatedAt: string | null;
  // from v_sub_plot_summary
  actualPercent: number;
  planPercent: number;
  variancePercent: number;
  varianceLabel: string;
  totalCost: number;
  deliveredTons: number;
  actualRevenue: number;
}

export interface NeighbourPlot {
  id: string;
  name: string;
  boundary: PolygonGeometry;
  plantingDate: string | null;
  lastCutDate: string | null;
}

export interface PlotActivity {
  id: string;
  /** Step 24: opens the edit form on /activities?edit=<key> (group id, or the row id for older activities) */
  editKey: string;
  /** Step 24b: harvest made from this delivery (edit the delivery instead) */
  deliveryId: string | null;
  subPlotId: string;
  subPlotName: string;
  stageIndex: number;
  stageName: string;
  taskName: string;
  planDate: string | null;
  actualDate: string | null;
  actualPercent: number;
  planPercent: number;
  status: string;
  varianceLabel: string;
  variancePercent: number;
  photoUrl: string | null;
  tons: number | null;
  /** Step 65: ตันที่ระบบประมาณให้ */
  tonsEstimated: boolean;
  actualRai: number | null;
  creatorName: string | null;
  /** Other plots saved in the same activity (multi-plot cut, step 20) */
  together: { id: string; name: string; tons: number | null; est?: boolean }[];
}

export interface PlotExpense {
  id: string;
  date: string;
  subPlotId: string;
  subPlotName: string;
  category: string;
  /** Step 69: ขั้นตอนของบิล ใช้แยกเงินลงทุน */
  stageName: string | null;
  description: string;
  amount: number;
  receiptUrl: string | null;
  verified: boolean;
  auto: boolean;
  /** Step 24: share of a bill split over several plots, e.g. "60%" (null = whole bill) */
  splitNote: string | null;
}

export interface PlotDelivery {
  id: string;
  dnNumber: string;
  date: string;
  customerName: string;
  product: string;
  truckPlate: string;
  /** whole sale */
  netTons: number;
  totalAmount: number;
  pricePerTon: number;
  /** part of the sale that came from the plot(s) on this page */
  tons: number;
  /** Step 65: มีส่วนที่ระบบประมาณ (ไม่ได้ใส่ตันรายแปลง) */
  tonsEstimated: boolean;
  /** Step 24: ไร่ที่ตัดของแปลงในหน้านี้ (null = ไม่ได้ใส่) */
  rai: number | null;
  amount: number;
  /** every plot of the sale with its tons (more than one when the sale was split) */
  plots: { id: string; name: string; tons: number; est?: boolean }[];
  poStatus: string;
}

export interface PlotNdvi {
  subPlotId: string;
  date: string;
  meanNdvi: number | null;
  breakdown: ClassBreakdown;
}

export interface PlotHeightSurvey {
  id: string;
  subPlotId: string;
  date: string;
  note: string | null;
  points: number;
  avgHeight: number | null;
  minHeight: number | null;
  maxHeight: number | null;
  /** point counts per height class */
  classes: ClassBreakdown;
}

/** Step 48d: an area drawn with an activity on this plot */
export interface PlotWorkArea {
  id: string;
  subPlotId: string;
  date: string | null;
  task: string;
  type: string;
  fromDelivery: boolean;
  circles: WorkCircle[];
}

export interface PlotDetail {
  plant: Plant;
  plots: PlotInfo[];
  /** every sub-plot of the same plant (for the map and links) */
  neighbours: NeighbourPlot[];
  /** every sub-plot of the plant, drawn or not (id + name) */
  allPlots: { id: string; name: string }[];
  activities: PlotActivity[];
  /** every drawn work area of these plots, newest first */
  workAreas: PlotWorkArea[];
  expenses: PlotExpense[];
  deliveries: PlotDelivery[];
  tasks: ScheduledTask[];
  tasksReady: boolean;
  ndvi: PlotNdvi[];
  heights: PlotHeightSurvey[];
  growthReady: boolean;
  /** true when a list hit its row limit */
  truncated: boolean;
}

const LIMIT = 1000;
const num = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const nullableNum = (v: unknown) => (v === null || v === undefined || v === "" ? null : num(v));
const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);

type Row = Record<string, unknown>;

export async function loadPlotDetail(
  supabase: SupabaseClient,
  opts: { plant: Plant; subPlotIds: string[]; today: string },
): Promise<PlotDetail> {
  const { plant, subPlotIds: ids, today } = opts;
  const idSet = new Set(ids);

  // Step 48d: drawn work areas of every activity on these plots (column missing before step-27 SQL → none)
  const workPromise = Promise.resolve(
    supabase
      .from("activities")
      .select("id, sub_plot_id, task_name, stage_index, actual_date, plan_date, delivery_id, work_areas")
      .in("sub_plot_id", ids)
      .not("work_areas", "is", null)
      .order("actual_date", { ascending: false, nullsFirst: false })
      .limit(500),
  );
  const [spRes, sumRes, actRes, expRes, delRes, splitRes, profRes, ndviRes, surveyRes, taskData] = await Promise.all([
    supabase.from("sub_plots").select("*").eq("plant_id", plant.id).order("name"),
    supabase.from("v_sub_plot_summary").select("*").in("sub_plot_id", ids),
    supabase
      .from("v_activity_variance")
      .select("*")
      .in("sub_plot_id", ids)
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("expenses")
      .select("*")
      .in("sub_plot_id", ids)
      .order("expense_date", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("deliveries")
      .select("*")
      .in("sub_plot_id", ids)
      .order("delivery_date", { ascending: false })
      .limit(LIMIT),
    supabase.from("delivery_plots").select("delivery_id, sub_plot_id, tons").in("sub_plot_id", ids),
    supabase.from("profiles").select("id, full_name"),
    supabase
      .from("ndvi_plot_stats")
      .select("sub_plot_id, mean_ndvi, good_rai, medium_rai, low_rai, bare_rai, other_rai, ndvi_scenes(scene_date)")
      .in("sub_plot_id", ids),
    supabase
      .from("height_surveys")
      .select("id, sub_plot_id, survey_date, note")
      .in("sub_plot_id", ids)
      .order("survey_date", { ascending: false })
      .limit(200),
    loadCropTasks(supabase, { today, plantId: plant.id }).catch(() => null),
  ]);
  // Step 24: bills split over several plots whose main plot is not on this page (error = SQL not run yet)
  const splitExpRes = await supabase
    .from("expenses")
    .select("*")
    .eq("plant_id", plant.id)
    .not("plot_split", "is", null)
    .order("expense_date", { ascending: false })
    .limit(LIMIT);

  const firstError = spRes.error ?? sumRes.error ?? actRes.error ?? expRes.error ?? delRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลแปลงไม่สำเร็จ: ${firstError.message}`);

  const spRows = (spRes.data ?? []) as Row[];
  const nameById = new Map(spRows.map((r) => [String(r.id), String(r.name)]));
  const summary = new Map(((sumRes.data ?? []) as Row[]).map((r) => [String(r.sub_plot_id), r]));
  const people = new Map(((profRes.data ?? []) as Row[]).map((p) => [String(p.id), (p.full_name as string) || null]));

  // --- plots ---
  const plots: PlotInfo[] = spRows
    .filter((r) => idSet.has(String(r.id)))
    .map((r) => {
      const s = summary.get(String(r.id)) ?? {};
      return {
        id: String(r.id),
        name: String(r.name),
        group: plotGroupOf(String(r.name)),
        cropType: String(r.crop_type ?? ""),
        areaRai: num(r.area_rai),
        budget: num(r.budget),
        targetTons: num(r.target_tons),
        targetRevenue: num(r.target_revenue),
        plantingDate: day(r.planting_date),
        lastCutDate: day(r.last_cut_date),
        plantedRai: nullableNum(r.planted_rai),
        lastFullCut: taskData?.subPlots.find((x) => x.id === String(r.id))?.lastCutDate ?? null,
        cutProgress: taskData?.subPlots.find((x) => x.id === String(r.id))?.cutProgress ?? null,
        note: (r.harvest_status_note as string | null) ?? null,
        boundary: (r.boundary as PolygonGeometry | null | undefined) ?? null,
        boundaryAreaRai: nullableNum(r.boundary_area_rai),
        boundaryUpdatedAt: (r.boundary_updated_at as string | null | undefined) ?? null,
        actualPercent: num(s.overall_actual_percent),
        planPercent: num(s.overall_plan_percent),
        variancePercent: num(s.variance_percent),
        varianceLabel: String(s.variance_label ?? ""),
        totalCost: num(s.total_cost),
        deliveredTons: num(s.delivered_tons),
        actualRevenue: num(s.actual_revenue),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "th", { numeric: true }));

  const neighbours: NeighbourPlot[] = spRows
    .filter((r) => r.boundary)
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      boundary: r.boundary as PolygonGeometry,
      plantingDate: day(r.planting_date),
      lastCutDate: day(r.last_cut_date),
    }));

  // --- activities (+ the other plots saved in the same multi-plot activity) ---
  const actRows = (actRes.data ?? []) as Row[];
  const groupIds = [...new Set(actRows.map((a) => a.group_id).filter(Boolean))] as string[];
  const siblings = new Map<string, { id: string; name: string; tons: number | null }[]>();
  if (groupIds.length) {
    const { data } = await supabase.from("activities").select("group_id, sub_plot_id, tons").in("group_id", groupIds);
    for (const r of (data ?? []) as Row[]) {
      const g = String(r.group_id);
      const list = siblings.get(g) ?? [];
      list.push({ id: String(r.sub_plot_id), name: nameById.get(String(r.sub_plot_id)) ?? "", tons: nullableNum(r.tons) });
      siblings.set(g, list);
    }
  }
  const activities: PlotActivity[] = actRows.map((a) => {
    const subPlotId = String(a.sub_plot_id);
    return {
      id: String(a.id),
      editKey: String(a.group_id ?? a.id),
      deliveryId: (a.delivery_id as string | null | undefined) ?? null,
      subPlotId,
      subPlotName: nameById.get(subPlotId) ?? "",
      stageIndex: num(a.stage_index),
      stageName: String(a.stage_name ?? ""),
      taskName: String(a.task_name ?? ""),
      planDate: day(a.plan_date),
      actualDate: day(a.actual_date),
      actualPercent: num(a.actual_percent),
      planPercent: num(a.plan_percent),
      status: String(a.status ?? ""),
      varianceLabel: String(a.variance_label ?? ""),
      variancePercent: num(a.variance_percent),
      photoUrl: (a.photo_url as string | null) ?? null,
      tons: nullableNum(a.tons),
      tonsEstimated: false,
      actualRai: nullableNum(a.actual_rai),
      creatorName: a.created_by ? (people.get(String(a.created_by)) ?? null) : null,
      together: a.group_id
        ? (siblings.get(String(a.group_id)) ?? [])
            .filter((x) => x.id !== subPlotId)
            .sort((x, y) => x.name.localeCompare(y.name, "th", { numeric: true }))
        : [],
    };
  });
  const activityDate = (a: PlotActivity) => a.actualDate ?? a.planDate ?? "";
  activities.sort((x, y) => activityDate(y).localeCompare(activityDate(x)) || x.subPlotName.localeCompare(y.subPlotName, "th", { numeric: true }));

  // --- expenses ---
  const expRows = new Map(((expRes.data ?? []) as Row[]).map((e) => [String(e.id), e]));
  for (const e of (splitExpRes.error ? [] : (splitExpRes.data ?? [])) as Row[]) expRows.set(String(e.id), e);
  const expenses: PlotExpense[] = [...expRows.values()].flatMap((e): PlotExpense[] => {
    const base = {
      id: String(e.id),
      date: day(e.expense_date) ?? "",
      category: String(e.category ?? ""),
      stageName: e.delivery_id ? null : ((e.stage_name as string | null) ?? null),
      description: String(e.description ?? ""),
      receiptUrl: (e.receipt_url as string | null) ?? null,
      verified: Boolean(e.verified),
      auto: Boolean(e.delivery_id),
    };
    const split = parsePlotSplit(e.plot_split);
    if (!split) {
      if (!idSet.has(String(e.sub_plot_id))) return [];
      return [{ ...base, subPlotId: String(e.sub_plot_id), subPlotName: nameById.get(String(e.sub_plot_id)) ?? "", amount: num(e.amount), splitNote: null }];
    }
    return split.plots
      .filter((p) => idSet.has(p.sub_plot_id))
      .map((p) => ({
        ...base,
        subPlotId: p.sub_plot_id,
        subPlotName: nameById.get(p.sub_plot_id) ?? "",
        amount: Math.round(num(e.amount) * p.share * 100) / 100,
        splitNote: `แบ่ง ${split.mode === "tons" && p.tons != null ? `${p.tons.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน · ` : ""}${(Math.round(p.share * 10000) / 100).toLocaleString("th-TH")}% ของบิล ฿${num(e.amount).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`,
      }));
  });
  expenses.sort((a, b) => b.date.localeCompare(a.date));

  // --- deliveries: direct ones + sales split over several plots (step 20b) ---
  const splitRows = (splitRes.error ? [] : (splitRes.data ?? [])) as Row[];
  const delRows = new Map(((delRes.data ?? []) as Row[]).map((d) => [String(d.id), d]));
  const missing = [...new Set(splitRows.map((s) => String(s.delivery_id)))].filter((id) => !delRows.has(id));
  if (missing.length) {
    const { data } = await supabase.from("deliveries").select("*").in("id", missing);
    for (const d of (data ?? []) as Row[]) delRows.set(String(d.id), d);
  }
  const allSplits = new Map<string, { id: string; name: string; tons: number; est?: boolean; rai: number | null }[]>();
  if (!splitRes.error && delRows.size) {
    const { data } = await supabase
      .from("delivery_plots")
      .select("*")
      .in("delivery_id", [...delRows.keys()]);
    for (const r of (data ?? []) as Row[]) {
      const list = allSplits.get(String(r.delivery_id)) ?? [];
      list.push({ id: String(r.sub_plot_id), name: nameById.get(String(r.sub_plot_id)) ?? "", tons: num(r.tons), est: Boolean(r.tons_estimated), rai: r.rai == null ? null : num(r.rai) });
      allSplits.set(String(r.delivery_id), list);
    }
  }
  // Step 65: กำกับรายการเก็บเกี่ยวที่ตันเป็นค่าประมาณ
  for (const a of activities) {
    const split = a.deliveryId ? allSplits.get(a.deliveryId) : undefined;
    if (!split) continue;
    const est = new Set(split.filter((p) => p.est).map((p) => p.id));
    a.tonsEstimated = est.has(a.subPlotId);
    a.together = a.together.map((t) => ({ ...t, est: est.has(t.id) }));
  }
  const deliveries: PlotDelivery[] = [...delRows.values()]
    .map((d) => {
      const id = String(d.id);
      const netTons = num(d.net_weight_tons);
      const totalAmount = num(d.total_amount);
      const split = allSplits.get(id);
      const plotsOfSale = split?.length
        ? [...split].sort((a, b) => b.tons - a.tons)
        : [{ id: String(d.sub_plot_id), est: false, name: nameById.get(String(d.sub_plot_id)) ?? "", tons: netTons, rai: d.cut_rai == null ? null : num(d.cut_rai) }];
      const mine = plotsOfSale.filter((p) => idSet.has(p.id));
      const tons = mine.reduce((s, p) => s + p.tons, 0);
      const rai = mine.some((p) => p.rai != null) ? mine.reduce((s, p) => s + (p.rai ?? 0), 0) : null;
      return {
        id,
        dnNumber: String(d.dn_number ?? ""),
        date: day(d.delivery_date) ?? "",
        customerName: String(d.customer_name ?? ""),
        product: String(d.product ?? "หญ้าสดสับ"),
        truckPlate: String(d.truck_plate ?? ""),
        netTons,
        totalAmount,
        pricePerTon: num(d.price_per_ton),
        tons,
        // ถ้าหน้านี้มีครบทุกแปลงของใบขาย ผลรวมคือน้ำหนักจริง
        tonsEstimated: mine.some((p) => p.est) && mine.length < plotsOfSale.length,
        rai,
        amount: netTons > 0 ? (totalAmount * tons) / netTons : 0,
        plots: plotsOfSale,
        poStatus: String(d.po_status ?? ""),
      };
    })
    .filter((d) => d.tons > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.dnNumber.localeCompare(a.dnNumber));

  // --- crop-task calendar (current cycle) ---
  const tasks = (taskData?.tasks ?? []).filter((t) => idSet.has(t.subPlot.id));

  // --- growth: NDVI + height surveys (step 22) ---
  const growthReady = !ndviRes.error && !surveyRes.error;
  const ndvi: PlotNdvi[] = (ndviRes.error ? [] : ((ndviRes.data ?? []) as Row[]))
    .map((r) => {
      const scene = r.ndvi_scenes as { scene_date?: string } | { scene_date?: string }[] | null;
      const date = Array.isArray(scene) ? scene[0]?.scene_date : scene?.scene_date;
      return {
        subPlotId: String(r.sub_plot_id),
        date: day(date) ?? "",
        meanNdvi: nullableNum(r.mean_ndvi),
        breakdown: {
          good: num(r.good_rai),
          medium: num(r.medium_rai),
          low: num(r.low_rai),
          bare: num(r.bare_rai),
          other: num(r.other_rai),
        },
      };
    })
    .filter((x) => x.date)
    .sort((a, b) => b.date.localeCompare(a.date));

  const surveys = (surveyRes.error ? [] : (surveyRes.data ?? [])) as Row[];
  const pointsBySurvey = new Map<string, number[]>();
  if (surveys.length) {
    const { data } = await supabase
      .from("height_points")
      .select("survey_id, height_m")
      .in("survey_id", surveys.map((s) => String(s.id)))
      .limit(20000);
    for (const p of (data ?? []) as Row[]) {
      const list = pointsBySurvey.get(String(p.survey_id)) ?? [];
      list.push(num(p.height_m));
      pointsBySurvey.set(String(p.survey_id), list);
    }
  }
  const heights: PlotHeightSurvey[] = surveys.map((s) => {
    const pts = pointsBySurvey.get(String(s.id)) ?? [];
    const classes = emptyBreakdown();
    for (const h of pts) classes[heightClass(h)] += 1;
    return {
      id: String(s.id),
      subPlotId: String(s.sub_plot_id),
      date: day(s.survey_date) ?? "",
      note: (s.note as string | null) ?? null,
      points: pts.length,
      avgHeight: pts.length ? pts.reduce((a, b) => a + b, 0) / pts.length : null,
      minHeight: pts.length ? Math.min(...pts) : null,
      maxHeight: pts.length ? Math.max(...pts) : null,
      classes,
    };
  });

  const workRes = await workPromise;
  const workAreas: PlotWorkArea[] = (workRes.error ? [] : ((workRes.data ?? []) as Row[]))
    .map((r) => ({
      id: String(r.id),
      subPlotId: String(r.sub_plot_id),
      date: day(r.actual_date) ?? day(r.plan_date),
      task: String(r.task_name ?? ""),
      type: workTypeOf(String(r.task_name ?? ""), r.stage_index === null || r.stage_index === undefined ? null : Number(r.stage_index)),
      fromDelivery: Boolean(r.delivery_id),
      circles: cleanCircles(r.work_areas),
    }))
    .filter((w) => w.circles.length);

  return {
    plant,
    plots,
    neighbours,
    workAreas,
    allPlots: spRows
      .map((r) => ({ id: String(r.id), name: String(r.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, "th", { numeric: true })),
    activities,
    expenses,
    deliveries,
    tasks,
    tasksReady: Boolean(taskData?.ready),
    ndvi,
    heights,
    growthReady,
    truncated: actRows.length >= LIMIT || expenses.length >= LIMIT || (delRes.data ?? []).length >= LIMIT,
  };
}
