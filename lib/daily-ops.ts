/**
 * Step 46: data for the daily operations email (รายงานการดำเนินงานประจำวัน):
 * revenue / expenses (total + per Plant, today + month to date), progress vs plan by plan type,
 * each activity with photos and work areas, tomorrow's plan and things to follow up.
 * Server only (takes a Supabase client; the cron passes the service-key client).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { planTypeOf, type TaskKind } from "@/lib/crop-tasks";
import type { DayExtra } from "@/lib/day-plan";
import type { PolygonGeometry } from "@/lib/geo";
import { loadDailyReport, type DailyReport, type ReportPhoto, type TaskReportRow } from "@/lib/task-reports";
import { loadGroupCosts } from "@/lib/task-costs";
import { cleanCircles, isStumpTask, tillageTypeOf, type WorkCircle } from "@/lib/work-areas";
import { loadDailyTargets, type DailyTargets } from "@/lib/daily-targets";

/** step 57: map colours by result (green done, amber partial, red planned but not done) */
export const RESULT_COLOR = { done: "#16A34A", partial: "#D97706", missed: "#DC2626" } as const;

export const PLAN_STYLE: Record<string, { label: string; icon: string; bar: string; soft: string; text: string }> = {
  cut: { label: "ตัดหญ้า", icon: "✂️", bar: "#EA580C", soft: "#FFEDD5", text: "#C2410C" },
  water: { label: "ให้น้ำ", icon: "💧", bar: "#2563EB", soft: "#DBEAFE", text: "#1D4ED8" },
  stump: { label: "เจียนตอ", icon: "🪵", bar: "#CA8A04", soft: "#FEF9C3", text: "#854D0E" },
  fertilizer: { label: "ให้ปุ๋ย", icon: "🌱", bar: "#9333EA", soft: "#F3E8FF", text: "#7E22CE" },
  replant: { label: "ปลูกซ่อม", icon: "🌿", bar: "#0D9488", soft: "#CCFBF1", text: "#0F766E" },
  planting: { label: "ปลูกใหม่", icon: "🌾", bar: "#16A34A", soft: "#DCFCE7", text: "#15803D" },
  disc3: { label: "ไถผาน 3", icon: "🚜", bar: "#7C2D12", soft: "#FFEDE5", text: "#7C2D12" },
  disc7: { label: "ไถผาน 7", icon: "🚜", bar: "#DB2777", soft: "#FCE7F3", text: "#9D174D" },
  rotary: { label: "Rotary", icon: "🚜", bar: "#0891B2", soft: "#CFFAFE", text: "#155E75" },
  soil: { label: "เตรียมดินอื่นๆ", icon: "🚜", bar: "#A8A29E", soft: "#F5F5F4", text: "#57534E" },
  other: { label: "งานอื่นๆ", icon: "📋", bar: "#64748B", soft: "#F1F5F9", text: "#475569" },
};
export const PLAN_ORDER = ["cut", "water", "stump", "fertilizer", "replant", "planting", "disc3", "disc7", "rotary", "soil", "other"];

/** Plan type of a task typed by hand (งานนอกแผน) from its name. */
export function guessPlanType(name: string): string {
  if (isStumpTask(name)) return "stump";
  const tillage = tillageTypeOf(name);
  if (tillage) return tillage;
  if (/^\s*(ไถ|เตรียมดิน)/.test(name)) return "soil";
  if (/ตัด|เก็บเกี่ยว/.test(name)) return "cut";
  if (/น้ำ/.test(name)) return "water";
  if (/ปุ๋ย/.test(name)) return "fertilizer";
  if (/ซ่อม/.test(name)) return "replant";
  if (/ปลูก/.test(name)) return "planting";
  if (/ไถ|เตรียมดิน/.test(name)) return "soil";
  return "other";
}

export interface PlantMoney {
  plantId: string;
  name: string;
  label: string;
  revenue: number;
  tons: number;
  trips: number;
  customers: string[];
  expense: number;
  byCategory: { category: string; amount: number }[];
  monthRevenue: number;
  monthTons: number;
  monthExpense: number;
  /** step 49c: year to date (1 Jan → date) */
  yearRevenue: number;
  yearTons: number;
  yearExpense: number;
  tasksDone: number;
  tasksTotal: number;
}

export interface OpsActivity {
  key: string;
  plantId: string;
  plantName: string;
  planType: string;
  task: string;
  plots: string[];
  subPlotIds: string[];
  status: "done" | "partial" | "moved" | "skipped";
  planRai: number | null;
  actualRai: number | null;
  qty: string;
  time: string;
  workers: number | null;
  who: string;
  notes: string[];
  /** step 49: causes chosen for late / not-as-planned work */
  causes: string[];
  photos: ReportPhoto[];
  photoCount: number;
  circles: WorkCircle[];
  cost: number | null;
  movedTo: string | null;
  extra: boolean;
  /** step 46b: cut recorded through a delivery note (ใบส่งมอบ), not a planned task: not counted in "งานตามแผน" */
  fromDelivery?: boolean;
  /** step 52: recorded straight in บันทึกกิจกรรม (no task report) */
  fromActivity?: boolean;
  /** step 52: rows behind the card, for the "จัดการรายการ" panel (delete report / edit activity) */
  reportIds?: string[];
  activityGroupIds?: string[];
  reporterIds?: string[];
}

export interface OpsProgress {
  planType: string;
  planRai: number;
  actualRai: number;
  done: number;
  total: number;
  movedTo: string | null;
}

export interface OpsMapPlant {
  plantId: string;
  name: string;
  /** every plot of the plant that has a boundary */
  plots: { id: string; name: string; boundary: PolygonGeometry }[];
  /** worked plots (fill colour) */
  worked: { subPlotId: string; color: string }[];
  circles: (WorkCircle & { color: string })[];
}

export interface DailyOps {
  date: string;
  monthStart: string;
  yearStart: string;
  plants: PlantMoney[];
  total: Omit<PlantMoney, "plantId" | "name" | "label" | "customers" | "byCategory"> & { byCategory: { category: string; amount: number }[] };
  workRai: number;
  workers: number;
  reporters: number;
  progress: OpsProgress[];
  activities: OpsActivity[];
  unreported: DailyReport["unreported"];
  nextPlan: DailyReport["nextPlan"];
  maps: OpsMapPlant[];
  alerts: { plantName: string; urgent: number; watch: number; checkMonth: string }[];
  /** step 49: work that was late / not as planned, grouped by cause */
  delays: { cause: string; items: string[] }[];
  /** step 57: daily targets (แผนรายวัน) vs actual + 7-day Gantt */
  targets: DailyTargets;
  /** nothing happened (no report, sale or expense) */
  empty: boolean;
}

const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);

const RESULT_ORDER: OpsActivity["status"][] = ["partial", "done", "moved", "skipped"];

export async function loadDailyOps(db: SupabaseClient, date: string): Promise<DailyOps> {
  const monthStart = `${date.slice(0, 7)}-01`;
  const yearStart = `${date.slice(0, 4)}-01-01`;
  const [plantsRes, report, delRes, expRes, tplRes, dayRes, checkRes] = await Promise.all([
    db.from("plants").select("id, code, name, source, dn_label").order("code"),
    loadDailyReport(db, { date }),
    db.from("deliveries").select("delivery_date, plant_id, net_weight_tons, total_amount, customer_name").gte("delivery_date", yearStart).lte("delivery_date", date).range(0, 49999),
    db.from("expenses").select("expense_date, plant_id, category, amount").gte("expense_date", yearStart).lte("expense_date", date).range(0, 49999),
    db.from("crop_task_templates").select("code, kind"),
    db.from("crop_day_plans").select("extras").eq("plan_date", date).maybeSingle(),
    db.from("plot_checks").select("plant_id, check_month, counts").order("check_month", { ascending: false }).limit(10),
  ]);
  const plantRows = (plantsRes.data ?? []) as { id: string; code: string; name: string; source: string | null; dn_label: string | null }[];
  const plantName = (id: string) => {
    const p = plantRows.find((x) => x.id === id);
    return p ? p.source || p.name : "";
  };

  const kindOf = new Map(((tplRes.error ? [] : tplRes.data ?? []) as { code: string; kind: TaskKind }[]).map((t) => [t.code, t.kind]));
  const extraType = new Map<string, string>();
  for (const e of ((dayRes.error ? null : (dayRes.data as { extras?: DayExtra[] } | null))?.extras ?? []) as DayExtra[])
    if (e.plan_type) extraType.set(e.id, e.plan_type);
  const typeOf = (r: TaskReportRow) => {
    if (r.templateCode && kindOf.has(r.templateCode)) return planTypeOf(kindOf.get(r.templateCode)!);
    if (r.dayExtraId && extraType.has(r.dayExtraId)) return extraType.get(r.dayExtraId)!;
    return guessPlanType(r.taskName);
  };

  // ---- money per plant
  const blank = (id: string): PlantMoney => {
    const p = plantRows.find((x) => x.id === id);
    return {
      plantId: id,
      name: p ? p.source || p.name : "",
      label: p?.dn_label ?? "",
      revenue: 0,
      tons: 0,
      trips: 0,
      customers: [],
      expense: 0,
      byCategory: [],
      monthRevenue: 0,
      monthTons: 0,
      monthExpense: 0,
      yearRevenue: 0,
      yearTons: 0,
      yearExpense: 0,
      tasksDone: 0,
      tasksTotal: 0,
    };
  };
  const byPlant = new Map(plantRows.map((p) => [p.id, blank(p.id)]));
  const get = (id: string) => {
    if (!byPlant.has(id)) byPlant.set(id, blank(id));
    return byPlant.get(id)!;
  };
  for (const d of (delRes.data ?? []) as { delivery_date: string; plant_id: string; net_weight_tons: number; total_amount: number; customer_name: string }[]) {
    const p = get(d.plant_id);
    p.yearRevenue += n(d.total_amount);
    p.yearTons += n(d.net_weight_tons);
    if (String(d.delivery_date).slice(0, 10) >= monthStart) {
      p.monthRevenue += n(d.total_amount);
      p.monthTons += n(d.net_weight_tons);
    }
    if (String(d.delivery_date).slice(0, 10) === date) {
      p.revenue += n(d.total_amount);
      p.tons += n(d.net_weight_tons);
      p.trips += 1;
      if (d.customer_name && !p.customers.includes(d.customer_name)) p.customers.push(d.customer_name);
    }
  }
  const cats = new Map<string, Map<string, number>>();
  for (const e of (expRes.data ?? []) as { expense_date: string; plant_id: string; category: string; amount: number }[]) {
    const p = get(e.plant_id);
    p.yearExpense += n(e.amount);
    if (String(e.expense_date).slice(0, 10) >= monthStart) p.monthExpense += n(e.amount);
    if (String(e.expense_date).slice(0, 10) === date) {
      p.expense += n(e.amount);
      const m = cats.get(e.plant_id) ?? new Map<string, number>();
      m.set(e.category, (m.get(e.category) ?? 0) + n(e.amount));
      cats.set(e.plant_id, m);
    }
  }
  for (const [id, m] of cats) get(id).byCategory = [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);

  // ---- activities (one card per task × reporter × plant)
  const groups = new Map<string, TaskReportRow[]>();
  for (const r of report.reports) {
    const k = `${r.plantId}|${r.templateCode ?? r.dayExtraId ?? r.taskName}|${r.reporterId ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const costOf = (list: TaskReportRow[]): number | null => {
    let sum = 0;
    let any = false;
    for (const g of new Set(list.map((x) => x.activityGroupId).filter(Boolean) as string[]))
      if (report.costs.groups[g]) {
        sum += report.costs.groups[g].amount;
        any = true;
      }
    for (const k of new Set(list.filter((x) => x.subPlotId).map((x) => `${x.subPlotId}|${x.reportDate}`)))
      if (report.costs.draws[k]) {
        sum += report.costs.draws[k].baht;
        any = true;
      }
    return any ? sum : null;
  };
  // step 52: photos added later on the activity a report made (edit in บันทึกกิจกรรม) show on the report card too
  const reportGroups = [...new Set(report.reports.map((r) => r.activityGroupId).filter(Boolean) as string[])];
  const groupPhotos = new Map<string, ReportPhoto[]>();
  if (reportGroups.length) {
    const { data, error } = await db.from("activities").select("*").in("group_id", reportGroups).limit(2000);
    if (!error)
      for (const r of (data ?? []) as { group_id: string; evidence?: unknown; photo_url?: unknown }[])
        groupPhotos.set(r.group_id, [...(groupPhotos.get(r.group_id) ?? []), ...activityPhotos(r)]);
  }
  const activities: OpsActivity[] = [];
  for (const [key, list] of groups) {
    const a = list[0];
    const statuses = list.map((x) => x.result);
    const worked = list.filter((x) => x.result === "done" || x.result === "partial");
    const status: OpsActivity["status"] = statuses.includes("partial")
      ? "partial"
      : statuses.includes("done")
        ? worked.length === list.length ? "done" : "partial"
        : statuses.includes("moved") ? "moved" : "skipped";
    const sumOrNull = (vals: (number | null)[]) => (vals.some((v) => v !== null) ? vals.reduce<number>((s, v) => s + (v ?? 0), 0) : null);
    const planRai = sumOrNull(list.map((x) => x.planRai));
    const actualRai = sumOrNull(worked.map((x) => (x.actualRai ?? (x.result === "done" ? x.planRai : null))));
    const qtyRows = list.filter((x) => x.qtyUnit && (x.planQty !== null || x.actualQty !== null));
    const qty = qtyRows.length
      ? `${qtyRows[0].planQty !== null ? `เป้า ${fmt(sumOrNull(qtyRows.map((x) => x.planQty)) ?? 0)} ` : ""}ได้ ${fmt(sumOrNull(qtyRows.map((x) => x.actualQty)) ?? 0)} ${qtyRows[0].qtyUnit}`
      : "";
    // Photos: "after" first, then "during", the rest last
    const rank = { after: 0, during: 1, other: 2, before: 3 } as const;
    const photos = uniquePhotos([
      ...list.flatMap((x) => x.photos),
      ...[...new Set(list.map((x) => x.activityGroupId).filter(Boolean) as string[])].flatMap((g) => groupPhotos.get(g) ?? []),
    ]).sort((p, q) => rank[p.stage] - rank[q.stage]);
    const pt = typeOf(a);
    activities.push({
      key,
      plantId: a.plantId,
      plantName: plantName(a.plantId) || a.source,
      planType: pt,
      task: a.taskName,
      plots: [...new Set(list.map((x) => x.plotName).filter(Boolean))],
      subPlotIds: [...new Set(list.map((x) => x.subPlotId).filter(Boolean) as string[])],
      status,
      planRai,
      actualRai,
      qty,
      time: a.timeRange,
      workers: list.reduce<number | null>((m, x) => (x.workers === null ? m : Math.max(m ?? 0, x.workers)), null),
      who: [a.reporterName, a.assigneeName && a.assigneeName !== a.reporterName ? `มอบหมาย: ${a.assigneeName}` : ""].filter(Boolean).join(" · "),
      notes: [...new Set(list.map((x) => x.note.trim()).filter(Boolean))],
      causes: [...new Set(list.map((x) => x.delayCause).filter(Boolean))],
      photos: photos.slice(0, 30),
      photoCount: photos.length,
      circles: worked.flatMap((x) => x.workAreas),
      cost: costOf(list),
      movedTo: list.find((x) => x.movedTo)?.movedTo ?? null,
      extra: a.kind === "extra" && !a.dayExtraId,
      reportIds: list.map((x) => x.id),
      activityGroupIds: [...new Set(list.map((x) => x.activityGroupId).filter(Boolean) as string[])],
      reporterIds: [...new Set(list.map((x) => x.reporterId).filter(Boolean) as string[])],
    });
  }
  // ---- Step 48: harvests recorded on delivery notes (auto rows) — cut area + photos drawn on them
  //      Skipped when every plot of that delivery was already reported as a cut today (no double card).
  const cutPlotsToday = new Set(activities.filter((a) => a.planType === "cut").flatMap((a) => a.subPlotIds));
  const harvestSelect = "id, delivery_id, plant_id, sub_plot_id, task_name, actual_rai, tons, work_areas, created_by";
  const loadHarvest = (cols: string) => db.from("activities").select(cols).not("delivery_id", "is", null).eq("actual_date", date).limit(500);
  let harvestRes = await loadHarvest(`${harvestSelect}, evidence`);
  if (harvestRes.error) harvestRes = await loadHarvest(harvestSelect); // before step-29b SQL: no photos column
  type HarvestRow = { id: string; delivery_id: string; plant_id: string; sub_plot_id: string | null; task_name: string; actual_rai: unknown; tons: unknown; work_areas: unknown; created_by: string | null; evidence?: unknown };
  const harvestRows = (harvestRes.error ? [] : harvestRes.data ?? []) as unknown as HarvestRow[];
  if (harvestRows.length) {
    const plotIds = [...new Set(harvestRows.map((r) => r.sub_plot_id).filter(Boolean) as string[])];
    const userIds = [...new Set(harvestRows.map((r) => r.created_by).filter(Boolean) as string[])];
    const [spRes, prRes] = await Promise.all([
      plotIds.length ? db.from("sub_plots").select("id, name").in("id", plotIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      userIds.length ? db.from("profiles").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
    ]);
    const plotName = new Map(((spRes.data ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
    const userName = new Map(((prRes.data ?? []) as { id: string; full_name: string }[]).map((r) => [r.id, r.full_name]));
    const byDelivery = new Map<string, HarvestRow[]>();
    for (const r of harvestRows) byDelivery.set(r.delivery_id, [...(byDelivery.get(r.delivery_id) ?? []), r]);
    const rank = { after: 0, during: 1, other: 2, before: 3 } as const;
    for (const [deliveryId, list] of byDelivery) {
      const ids = list.map((r) => r.sub_plot_id).filter(Boolean) as string[];
      if (ids.length && ids.every((id) => cutPlotsToday.has(id))) continue;
      const a = list[0];
      const rai = list.some((r) => r.actual_rai !== null && r.actual_rai !== undefined) ? list.reduce((s, r) => s + n(r.actual_rai), 0) : null;
      const tons = list.reduce((s, r) => s + n(r.tons), 0);
      const photos: ReportPhoto[] = (Array.isArray(a.evidence) ? (a.evidence as { stage?: string; url?: string }[]) : [])
        .filter((e) => typeof e.url === "string")
        .map((e) => ({ url: e.url!, stage: (e.stage === "before" || e.stage === "during" || e.stage === "after" ? e.stage : "other") as ReportPhoto["stage"] }))
        .sort((p, q) => rank[p.stage] - rank[q.stage]);
      activities.push({
        key: `dn|${deliveryId}`,
        plantId: a.plant_id,
        plantName: plantName(a.plant_id),
        planType: "cut",
        task: a.task_name,
        plots: [...new Set(ids.map((id) => plotName.get(id) ?? "").filter(Boolean))],
        subPlotIds: [...new Set(ids)],
        status: "done",
        planRai: null,
        actualRai: rai,
        qty: tons ? `${fmt(Math.round(tons * 100) / 100)} ตัน (จากใบส่งมอบ)` : "จากใบส่งมอบ",
        time: "",
        workers: null,
        who: (a.created_by && userName.get(a.created_by)) || "",
        notes: [],
        causes: [],
        photos: photos.slice(0, 30),
        photoCount: photos.length,
        circles: list.flatMap((r) => cleanCircles(r.work_areas)),
        cost: null,
        movedTo: null,
        extra: false,
        fromDelivery: true,
      });
    }
  }

  // ---- Step 52: work recorded straight in บันทึกกิจกรรม (not through งานวันนี้ / รายงานผล),
  //      e.g. watering entered on the activities page. Same day = actual date (or plan date when no actual date).
  //      Skipped when a task report of today already made that activity (no double card).
  const fromReports = new Set(report.reports.map((r) => r.activityGroupId).filter(Boolean) as string[]);
  const actRes = await db
    .from("activities")
    .select("*")
    .is("delivery_id", null)
    .or(`actual_date.eq.${date},and(actual_date.is.null,plan_date.eq.${date})`)
    .limit(1000);
  type ActRow = {
    id: string; group_id: string | null; plant_id: string; sub_plot_id: string | null; stage_index: number | null; task_name: string | null;
    status: string | null; status_hold?: string | null; plan_rai?: unknown; actual_rai?: unknown; work_areas?: unknown; evidence?: unknown;
    labor_count?: unknown; responsible_name?: string | null; result_note?: string | null; issue_note?: string | null; water_m3?: unknown; pump_hours?: unknown;
    created_by: string | null;
  };
  const actRows = ((actRes.error ? [] : actRes.data ?? []) as unknown as ActRow[]).filter((r) => !(r.group_id && fromReports.has(r.group_id)));
  if (actRows.length) {
    const plotIds = [...new Set(actRows.map((r) => r.sub_plot_id).filter(Boolean) as string[])];
    const userIds = [...new Set(actRows.map((r) => r.created_by).filter(Boolean) as string[])];
    const [spRes, prRes] = await Promise.all([
      plotIds.length ? db.from("sub_plots").select("id, name").in("id", plotIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      userIds.length ? db.from("profiles").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
    ]);
    const plotName = new Map(((spRes.data ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
    const userName = new Map(((prRes.data ?? []) as { id: string; full_name: string }[]).map((r) => [r.id, r.full_name]));
    const byGroup = new Map<string, ActRow[]>();
    for (const r of actRows) byGroup.set(r.group_id ?? r.id, [...(byGroup.get(r.group_id ?? r.id) ?? []), r]);
    const actCosts = await loadGroupCosts(db, [...byGroup.keys()]);
    const rank = { after: 0, during: 1, other: 2, before: 3 } as const;
    const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v) || 0);
    for (const [gid, list] of byGroup) {
      const a = list[0];
      const task = String(a.task_name ?? "").trim() || "กิจกรรม";
      let pt = guessPlanType(task);
      if (pt === "other" && a.stage_index === 3) pt = "cut";
      const status: OpsActivity["status"] =
        a.status_hold === "ยกเลิก" ? "skipped" : a.status === "เสร็จสิ้น" ? "done" : "partial";
      const plans = list.map((r) => numOrNull(r.plan_rai));
      const actuals = list.map((r) => numOrNull(r.actual_rai));
      const planRai = plans.some((v) => v !== null) ? plans.reduce<number>((s2, v) => s2 + (v ?? 0), 0) : null;
      const actualRai = status === "skipped" ? null : actuals.some((v) => v !== null) ? actuals.reduce<number>((s2, v) => s2 + (v ?? 0), 0) : null;
      const photos = uniquePhotos(list.flatMap(activityPhotos)).sort((p, q) => rank[p.stage] - rank[q.stage]);
      const water = n(a.water_m3) ? `น้ำ ${fmt(n(a.water_m3))} ลบ.ม.` : "";
      const pump = n(a.pump_hours) ? `ปั๊ม ${fmt(n(a.pump_hours))} ชม.` : "";
      const ids = [...new Set(list.map((r) => r.sub_plot_id).filter(Boolean) as string[])];
      activities.push({
        key: `act|${gid}`,
        plantId: a.plant_id,
        plantName: plantName(a.plant_id),
        planType: pt,
        task,
        plots: ids.map((id) => plotName.get(id) ?? "").filter(Boolean),
        subPlotIds: ids,
        status,
        planRai,
        actualRai,
        qty: [water, pump].filter(Boolean).join(" · "),
        time: "",
        workers: numOrNull(a.labor_count),
        who: [(a.created_by && userName.get(a.created_by)) || "", a.responsible_name ? `ผู้รับผิดชอบ: ${a.responsible_name}` : ""].filter(Boolean).join(" · "),
        notes: [a.result_note, a.issue_note].map((x) => String(x ?? "").trim()).filter(Boolean),
        causes: [],
        photos: photos.slice(0, 30),
        photoCount: photos.length,
        circles: status === "skipped" ? [] : list.flatMap((r) => cleanCircles(r.work_areas)),
        cost: actCosts.get(gid)?.amount ?? null,
        movedTo: null,
        extra: false,
        fromActivity: true,
        activityGroupIds: a.group_id ? [a.group_id] : [],
        reporterIds: a.created_by ? [a.created_by] : [],
      });
    }
  }

  activities.sort(
    (x, y) =>
      plantRows.findIndex((p) => p.id === x.plantId) - plantRows.findIndex((p) => p.id === y.plantId) ||
      RESULT_ORDER.indexOf(x.status) - RESULT_ORDER.indexOf(y.status) ||
      PLAN_ORDER.indexOf(x.planType) - PLAN_ORDER.indexOf(y.planType),
  );

  // ---- progress by plan type
  const prog = new Map<string, OpsProgress>();
  for (const a of activities) {
    if (a.fromDelivery) continue;
    const p = prog.get(a.planType) ?? { planType: a.planType, planRai: 0, actualRai: 0, done: 0, total: 0, movedTo: null };
    p.planRai += a.planRai ?? a.actualRai ?? 0;
    p.actualRai += a.actualRai ?? 0;
    p.total += 1;
    if (a.status === "done") p.done += 1;
    if (a.movedTo && !p.movedTo) p.movedTo = a.movedTo;
    prog.set(a.planType, p);
    const pm = get(a.plantId);
    pm.tasksTotal += 1;
    if (a.status === "done") pm.tasksDone += 1;
  }
  for (const u of report.unreported) {
    const t = guessPlanType(u.taskName);
    const p = prog.get(t) ?? { planType: t, planRai: 0, actualRai: 0, done: 0, total: 0, movedTo: null };
    p.total += 1;
    prog.set(t, p);
  }
  const progress = PLAN_ORDER.map((t) => prog.get(t)).filter((p): p is OpsProgress => !!p);

  // ---- maps: per plant with worked plots that have a boundary, or drawn circles
  const targets = await loadDailyTargets(db, date, { plantName, kindOf });
  const mapPlantIds = [
    ...new Set([
      ...activities.filter((a) => a.circles.length || a.subPlotIds.length).map((a) => a.plantId),
      ...targets.today.filter((t) => t.subPlotIds.length && t.plantId).map((t) => t.plantId),
    ]),
  ];
  const maps: OpsMapPlant[] = [];
  if (mapPlantIds.length) {
    const { data } = await db.from("sub_plots").select("id, plant_id, name, boundary").in("plant_id", mapPlantIds).range(0, 4999);
    const rows = (data ?? []) as { id: string; plant_id: string; name: string; boundary: PolygonGeometry | null }[];
    for (const pid of mapPlantIds) {
      const plots = rows
        .filter((r) => r.plant_id === pid && r.boundary?.type === "Polygon" && Array.isArray(r.boundary.coordinates?.[0]))
        .map((r) => ({ id: r.id, name: r.name, boundary: r.boundary! }));
      const acts = activities.filter((a) => a.plantId === pid && a.status !== "moved" && a.status !== "skipped");
      const colorOf = (a: OpsActivity) => (a.status === "done" ? RESULT_COLOR.done : RESULT_COLOR.partial);
      // red = planned today (แผนรายวัน) but not done; listed first so worked plots win
      const missed = targets.today
        .filter((t) => t.plantId === pid && (t.status === "none" || t.status === "moved" || t.status === "skipped"))
        .flatMap((t) => t.subPlotIds.map((id) => ({ subPlotId: id, color: RESULT_COLOR.missed })));
      const worked = [...missed, ...acts.flatMap((a) => a.subPlotIds.map((id) => ({ subPlotId: id, color: colorOf(a) })))];
      const circles = acts.flatMap((a) => a.circles.map((c) => ({ ...c, color: colorOf(a) })));
      const ids = new Set(plots.map((p) => p.id));
      if (!circles.length && !worked.some((w) => ids.has(w.subPlotId))) continue;
      maps.push({ plantId: pid, name: plantName(pid), plots, worked, circles });
    }
  }

  // ---- follow-ups: latest plot check (step 44) within 16 days
  const alerts: DailyOps["alerts"] = [];
  const seen = new Set<string>();
  for (const c of (checkRes.error ? [] : checkRes.data ?? []) as { plant_id: string; check_month: string; counts: Record<string, number> | null }[]) {
    if (seen.has(c.plant_id)) continue;
    seen.add(c.plant_id);
    const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${String(c.check_month).slice(0, 10)}T00:00:00Z`)) / 86_400_000;
    if (days < 0 || days > 16) continue;
    const urgent = n(c.counts?.urgent);
    const watch = n(c.counts?.watch);
    if (urgent || watch) alerts.push({ plantName: plantName(c.plant_id), urgent, watch, checkMonth: String(c.check_month).slice(0, 10) });
  }

  const plants = [...byPlant.values()].filter((p) => p.name);
  // step 57: with a day plan, "งานตามแผน" counts the day plan's targets (same numbers as section ③)
  const usePlan = targets.today.length > 0;
  if (usePlan)
    for (const p of plants) {
      const mine = targets.today.filter((t) => t.plantId === p.plantId);
      p.tasksTotal = mine.length;
      p.tasksDone = mine.filter((t) => t.status === "done").length;
    }
  const sum = (f: (p: PlantMoney) => number) => plants.reduce((s, p) => s + f(p), 0);
  const allCats = new Map<string, number>();
  for (const p of plants) for (const c of p.byCategory) allCats.set(c.category, (allCats.get(c.category) ?? 0) + c.amount);
  const total = {
    revenue: sum((p) => p.revenue),
    tons: sum((p) => p.tons),
    trips: sum((p) => p.trips),
    expense: sum((p) => p.expense),
    monthRevenue: sum((p) => p.monthRevenue),
    monthTons: sum((p) => p.monthTons),
    monthExpense: sum((p) => p.monthExpense),
    yearRevenue: sum((p) => p.yearRevenue),
    yearTons: sum((p) => p.yearTons),
    yearExpense: sum((p) => p.yearExpense),
    tasksDone: usePlan ? targets.score.done : sum((p) => p.tasksDone),
    tasksTotal: usePlan ? targets.today.length : sum((p) => p.tasksTotal) + report.unreported.length,
    byCategory: [...allCats].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  };
  const workRai = activities.reduce((s, a) => s + (a.actualRai ?? 0), 0);

  return {
    date,
    monthStart,
    yearStart,
    plants,
    total,
    workRai,
    workers: report.workers,
    reporters: report.reporters,
    progress,
    activities,
    unreported: report.unreported,
    nextPlan: report.nextPlan,
    maps,
    alerts,
    delays: (() => {
      const m = new Map<string, string[]>();
      for (const a of activities) {
        if (a.status === "done") continue;
        const label = `${a.task} ${a.plots.join(", ")}${a.notes.length ? ` (${a.notes[0]})` : ""}`.trim();
        for (const c of a.causes.length ? a.causes : ["ไม่ระบุสาเหตุ"]) m.set(c, [...(m.get(c) ?? []), label]);
      }
      return [...m].map(([cause, items]) => ({ cause, items })).sort((x, y) => y.items.length - x.items.length);
    })(),
    targets,
    empty: !activities.length && !total.trips && !total.expense && !targets.today.length,
  };
}

/** step 52: photos saved on an activity (evidence list + the older single photo_url), PDFs left out */
function activityPhotos(r: { evidence?: unknown; photo_url?: unknown }): ReportPhoto[] {
  const list = (Array.isArray(r.evidence) ? (r.evidence as { stage?: string; url?: string }[]) : []).map((e) => ({ url: e?.url, stage: e?.stage }));
  if (typeof r.photo_url === "string") list.push({ url: r.photo_url, stage: "other" });
  return list
    .filter((e): e is { url: string; stage: string | undefined } => typeof e.url === "string" && /^https:\/\//.test(e.url) && !/\.pdf($|\?)/i.test(e.url))
    .map((e) => ({ url: e.url, stage: (e.stage === "before" || e.stage === "during" || e.stage === "after" ? e.stage : "other") as ReportPhoto["stage"] }));
}

function uniquePhotos(list: ReportPhoto[]): ReportPhoto[] {
  const seen = new Set<string>();
  return list.filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)));
}

function fmt(v: number): string {
  return v.toLocaleString("th-TH", { maximumFractionDigits: 2 });
}
