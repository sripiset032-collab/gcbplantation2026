/**
 * Step 33: reports of work done against the crop-task plan (actual vs plan, photos, drawn areas)
 * and the daily "สรุปงาน Operation ประจำวัน เทียบแผน" report built from them.
 */
import { loadDrawCosts, loadGroupCosts, type GroupCost } from "@/lib/task-costs";
import { extraWho, qtyText, type DayExtra } from "@/lib/day-plan";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, cycleWord, loadCropTasks, type ScheduledTask, workArea } from "@/lib/crop-tasks";
import type { PolygonGeometry } from "@/lib/geo";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";

export type ReportResult = "done" | "partial" | "moved" | "skipped";
export type PhotoStage = "before" | "during" | "after" | "other";

export const RESULT_LABEL: Record<ReportResult, string> = {
  done: "ตามแผน",
  partial: "บางส่วน",
  moved: "ยกไป",
  skipped: "ไม่ทำ",
};

export const PHOTO_STAGE_LABEL: Record<PhotoStage, string> = {
  before: "ก่อน",
  during: "ระหว่าง",
  after: "หลัง",
  other: "อื่นๆ",
};

export interface ReportPhoto {
  url: string;
  stage: PhotoStage;
}

export interface TaskReportRow {
  id: string;
  reportDate: string;
  kind: "plan" | "extra";
  plantId: string;
  subPlotId: string | null;
  plotName: string;
  source: string;
  templateCode: string | null;
  taskName: string;
  result: ReportResult;
  planRai: number | null;
  actualRai: number | null;
  movedTo: string | null;
  timeRange: string;
  workers: number | null;
  hours: number | null;
  workAreas: WorkCircle[];
  photos: ReportPhoto[];
  note: string;
  /** step 49: why late / not as planned */
  delayCause: string;
  reporterId: string | null;
  reporterName: string;
  assigneeName: string | null;
  /** step 35: activity this report created (bills are linked to it) */
  activityGroupId: string | null;
  /** step 41b: answer to a task of the day plan (area + quantity) */
  dayExtraId: string | null;
  planQty: number | null;
  actualQty: number | null;
  qtyUnit: string;
}

export interface NextPlanRow {
  taskName: string;
  plots: string[];
  areaRai: number;
  assignee: string | null;
  detail: string;
}

export interface DailyReport {
  date: string;
  next: string;
  ready: boolean;
  reports: TaskReportRow[];
  /** assigned (or due) tasks of the day that nobody reported */
  unreported: { taskName: string; plots: string[]; assignee: string | null }[];
  nextPlan: NextPlanRow[];
  boundaries: Record<string, { name: string; boundary: PolygonGeometry | null }>;
  reporters: number;
  workers: number;
  /** step 35: linked bills per activity group + fuel drawn per "subPlotId|date" */
  costs: { groups: Record<string, GroupCost>; draws: Record<string, { liters: number; baht: number }>; total: number };
}

export function cleanPhotos(input: unknown): ReportPhoto[] {
  if (!Array.isArray(input)) return [];
  const stages: PhotoStage[] = ["before", "during", "after", "other"];
  return input
    .slice(0, 30)
    .map((p) => ({ url: String((p as ReportPhoto)?.url ?? ""), stage: (p as ReportPhoto)?.stage }))
    .filter((p) => /^https:\/\//.test(p.url))
    .map((p) => ({ url: p.url, stage: stages.includes(p.stage as PhotoStage) ? (p.stage as PhotoStage) : "other" }));
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Loads everything the daily report page / email / LINE summary needs. */
export async function loadDailyReport(
  supabase: SupabaseClient,
  opts: { date: string; plantId?: string | null },
): Promise<DailyReport> {
  const next = addDays(opts.date, 1);
  let rq = supabase.from("crop_task_reports").select("*").eq("report_date", opts.date).order("created_at");
  if (opts.plantId) rq = rq.eq("plant_id", opts.plantId);
  let mq = supabase.from("crop_task_reports").select("*").eq("moved_to", next);
  if (opts.plantId) mq = mq.eq("plant_id", opts.plantId);
  const [rRes, mRes, today, tomorrow, dpRes] = await Promise.all([
    rq,
    mq,
    loadCropTasks(supabase, { today: opts.date, plantId: opts.plantId }),
    loadCropTasks(supabase, { today: next, plantId: opts.plantId }),
    supabase.from("crop_day_plans").select("plan_date, extras").in("plan_date", [opts.date, next]),
  ]);
  // step 41b: tasks of the day plan (today's = plan vs actual, tomorrow's = section 2)
  const dayPlans = new Map<string, DayExtra[]>();
  for (const d of (dpRes.error ? [] : dpRes.data ?? []) as { plan_date: string; extras: DayExtra[] }[])
    dayPlans.set(String(d.plan_date).slice(0, 10), (Array.isArray(d.extras) ? d.extras : []).filter((e) => !opts.plantId || e.plant_id === opts.plantId));
  const ready = !rRes.error;
  let raw = ready ? ((rRes.data ?? []) as Record<string, unknown>[]) : [];
  // step 52: a report whose activity was deleted (or moved to another day) in บันทึกกิจกรรม
  //          no longer counts — the activity list is the record of what was done.
  const linked = [...new Set(raw.map((r) => r.activity_group_id).filter(Boolean))] as string[];
  if (linked.length) {
    const { data, error } = await supabase.from("activities").select("group_id, actual_date, plan_date").in("group_id", linked).limit(5000);
    if (!error) {
      const dayOf = new Map<string, Set<string>>();
      for (const a of (data ?? []) as { group_id: string; actual_date: string | null; plan_date: string | null }[]) {
        const s = dayOf.get(a.group_id) ?? new Set<string>();
        s.add(String(a.actual_date ?? a.plan_date ?? "").slice(0, 10));
        dayOf.set(a.group_id, s);
      }
      raw = raw.filter((r) => !r.activity_group_id || dayOf.get(String(r.activity_group_id))?.has(opts.date));
    }
  }
  const moved = mRes.error ? [] : ((mRes.data ?? []) as Record<string, unknown>[]);

  const plots = new Map(today.subPlots.map((s) => [s.id, s]));
  const reporterIds = [...new Set(raw.map((r) => r.reported_by).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (reporterIds.length) {
    const { data } = await supabase.from("profiles").select("id, full_name").in("id", reporterIds);
    for (const p of (data ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name);
  }
  const assignOf = (spId: unknown, code: unknown) =>
    today.tasks.find((t) => t.subPlot.id === spId && t.template.code === code)?.assignment?.assigneeName ?? null;

  const toRow = (r: Record<string, unknown>): TaskReportRow => {
    const sp = r.sub_plot_id ? plots.get(String(r.sub_plot_id)) : undefined;
    return {
      id: String(r.id),
      reportDate: String(r.report_date).slice(0, 10),
      kind: r.kind === "extra" ? "extra" : "plan",
      plantId: String(r.plant_id),
      subPlotId: (r.sub_plot_id as string | null) ?? null,
      plotName: sp?.name ?? "",
      source: sp?.source ?? "",
      templateCode: (r.template_code as string | null) ?? null,
      taskName: String(r.task_name ?? ""),
      result: (["done", "partial", "moved", "skipped"].includes(String(r.result)) ? r.result : "done") as ReportResult,
      planRai: num(r.plan_rai),
      actualRai: num(r.actual_rai),
      movedTo: r.moved_to ? String(r.moved_to).slice(0, 10) : null,
      timeRange: String(r.time_range ?? ""),
      workers: num(r.workers),
      hours: num(r.hours),
      workAreas: cleanCircles(r.work_areas),
      photos: cleanPhotos(r.photos),
      note: String(r.note ?? ""),
      delayCause: String(r.delay_cause ?? ""),
      reporterId: (r.reported_by as string | null) ?? null,
      reporterName: r.reported_by ? names.get(String(r.reported_by)) ?? "" : "",
      assigneeName: assignOf(r.sub_plot_id, r.template_code),
      activityGroupId: (r.activity_group_id as string | null) ?? null,
      dayExtraId: (r.day_extra_id as string | null) ?? null,
      planQty: num(r.plan_qty),
      actualQty: num(r.actual_qty),
      qtyUnit: String(r.qty_unit ?? ""),
    };
  };
  const reports = raw.map(toRow);

  // Assigned tasks due today that have no report yet
  const reported = new Set(reports.map((r) => `${r.subPlotId}|${r.templateCode}`));
  const unreportedMap = new Map<string, { taskName: string; plots: string[]; assignee: string | null }>();
  for (const t of today.tasks) {
    if (!t.assignment || t.status === "done" || t.windowStart > opts.date) continue;
    if (reported.has(`${t.subPlot.id}|${t.template.code}`)) continue;
    const k = `${t.template.code}|${t.assignment.assigneeId}`;
    const g = unreportedMap.get(k) ?? { taskName: t.template.name, plots: [], assignee: t.assignment.assigneeName };
    g.plots.push(t.subPlot.name);
    unreportedMap.set(k, g);
  }

  const plotLabel = (id: string) => (id ? plots.get(id)?.name ?? "" : "");
  const answered = new Set(reports.map((x) => x.dayExtraId).filter(Boolean));
  for (const e of dayPlans.get(opts.date) ?? [])
    if (!answered.has(e.id))
      unreportedMap.set(`day|${e.id}`, { taskName: `${e.task_name}${qtyText(e.qty, e.unit) ? ` (เป้า ${qtyText(e.qty, e.unit)})` : ""}`, plots: plotLabel(e.sub_plot_id) ? [plotLabel(e.sub_plot_id)] : [], assignee: extraWho(e) || null });

  const nextPlan = [
    ...(dayPlans.get(next) ?? []).map((e) => ({
      taskName: e.task_name,
      plots: plotLabel(e.sub_plot_id) ? [plotLabel(e.sub_plot_id)] : [],
      areaRai: 0,
      assignee: extraWho(e) || null,
      detail: ["แผนรายวัน", qtyText(e.qty, e.unit) ? `เป้า ${qtyText(e.qty, e.unit)}` : "", e.note].filter(Boolean).join(" · "),
    })),
    ...buildNextPlan(tomorrow.tasks, next, moved.map(toRow)),
  ].slice(0, 50);

  const boundaries: DailyReport["boundaries"] = {};
  const withAreas = [...new Set(reports.filter((r) => r.workAreas.length && r.subPlotId).map((r) => r.subPlotId!))];
  if (withAreas.length) {
    const { data } = await supabase.from("sub_plots").select("*").in("id", withAreas);
    for (const s of (data ?? []) as { id: string; name: string; boundary?: PolygonGeometry | null }[])
      boundaries[s.id] = { name: s.name, boundary: s.boundary ?? null };
  }

  const reporterSet = new Set(reports.map((r) => r.reporterId).filter(Boolean));
  // workers: largest head-count reported per reporter (the same crew does several tasks)
  const perReporter = new Map<string, number>();
  for (const r of reports) if (r.workers !== null) perReporter.set(r.reporterId ?? "", Math.max(perReporter.get(r.reporterId ?? "") ?? 0, r.workers));

  const [groupCosts, drawCosts] = await Promise.all([
    loadGroupCosts(supabase, reports.map((x) => x.activityGroupId ?? "")),
    loadDrawCosts(supabase, reports.filter((x) => x.subPlotId).map((x) => ({ subPlotId: x.subPlotId!, date: x.reportDate }))),
  ]);
  const costs = { groups: Object.fromEntries(groupCosts), draws: Object.fromEntries(drawCosts), total: 0 };
  costs.total = [...groupCosts.values()].reduce((s, g) => s + g.amount, 0) + [...drawCosts.values()].reduce((s, d) => s + d.baht, 0);

  return {
    date: opts.date,
    next,
    costs,
    ready,
    reports,
    unreported: [...unreportedMap.values()],
    nextPlan,
    boundaries,
    reporters: reporterSet.size,
    workers: [...perReporter.values()].reduce((s, n) => s + n, 0),
  };
}

/** Tomorrow: carried-over work first, then calendar tasks whose window covers tomorrow (or assigned and late). */
function buildNextPlan(tasks: ScheduledTask[], next: string, moved: TaskReportRow[]): NextPlanRow[] {
  const out: NextPlanRow[] = [];
  const carried = new Set<string>();
  for (const m of moved) {
    carried.add(`${m.subPlotId}|${m.templateCode}`);
    const left = m.result === "partial" && m.planRai !== null && m.actualRai !== null ? Math.max(0, m.planRai - m.actualRai) : m.planRai ?? 0;
    out.push({
      taskName: m.result === "partial" ? `${m.taskName} (เก็บตก)` : m.taskName,
      plots: m.plotName ? [m.plotName] : [],
      areaRai: left,
      assignee: m.assigneeName,
      detail: `ยกมาจาก ${shortDate(m.reportDate)}${m.note ? ` · ${m.note}` : ""}`,
    });
  }
  const groups = new Map<string, { t: ScheduledTask; plots: string[]; area: number; assignees: Set<string> }>();
  for (const t of tasks) {
    if (t.status === "done" || carried.has(`${t.subPlot.id}|${t.template.code}`)) continue;
    const inWindow = t.windowStart <= next && next <= t.windowEnd;
    if (!inWindow && !(t.status === "overdue" && t.assignment)) continue;
    const k = `${t.template.code}|${t.dueDate}`;
    const g = groups.get(k) ?? { t, plots: [], area: 0, assignees: new Set<string>() };
    g.plots.push(t.subPlot.name);
    g.area += workArea(t.subPlot);
    if (t.assignment) g.assignees.add(t.assignment.assigneeName);
    groups.set(k, g);
  }
  for (const g of [...groups.values()].sort((a, b) => a.t.dueDate.localeCompare(b.t.dueDate))) {
    out.push({
      taskName: g.t.template.name,
      plots: g.plots,
      areaRai: g.area,
      assignee: g.assignees.size ? [...g.assignees].join(", ") : null,
      detail: `วันที่ ${g.t.template.dayOffset} ${cycleWord(g.t.cycleKind)} · ครบกำหนด ${shortDate(g.t.dueDate)}${g.t.status === "overdue" ? " (เลยกำหนด)" : ""}`,
    });
  }
  return out.slice(0, 40);
}

export function shortDate(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}/${m}`;
}

export function thaiLongDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00+07:00`);
  return new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).format(d);
}

/** Headline numbers used on the page, in the email and in LINE. */
export function reportStats(r: DailyReport) {
  const plan = r.reports.filter((x) => x.kind === "plan");
  const onPlan = plan.filter((x) => x.result === "done").length;
  const water = plan.filter((x) => x.templateCode?.startsWith("W") && x.planRai !== null);
  const waterPlan = water.reduce((s, x) => s + (x.planRai ?? 0), 0);
  const waterActual = water.reduce((s, x) => s + (x.result === "moved" || x.result === "skipped" ? 0 : x.actualRai ?? 0), 0);
  return {
    planCount: plan.length,
    onPlan,
    moved: plan.filter((x) => x.result === "moved").length,
    partial: plan.filter((x) => x.result === "partial").length,
    extra: r.reports.filter((x) => x.kind === "extra").length,
    waterPlan,
    waterActual,
    photos: r.reports.reduce((s, x) => s + x.photos.length, 0),
  };
}
