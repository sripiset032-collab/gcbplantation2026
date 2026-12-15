import type { SupabaseClient } from "@supabase/supabase-js";
import { daysBetween } from "@/lib/format";
import { cutRounds, type CutEvent } from "@/lib/cut-rounds";

export type TaskKind =
  | "water"
  | "germination"
  | "replant"
  | "weed"
  | "fertilizer"
  | "harvest_check"
  | "stump"
  | "cut"
  | "planting"
  | "other";

/**
 * What a template counts its days from (step 34). new = the planned date of a new planting.
 * cut_first (step 40) = the FIRST day of the latest harvest round (tid: watering within 7 days of the first cut day),
 * while "cut" counts from the day the round finished (the last cut day).
 */
export type AppliesTo = "plant" | "cut" | "both" | "new" | "cut_first";
export type CycleKind = "plant" | "cut" | "new" | "cut_first";

export interface TaskTemplate {
  code: string;
  sortOrder: number;
  name: string;
  kind: TaskKind;
  dayOffset: number;
  daysBefore: number;
  daysAfter: number;
  dependsOn: string | null;
  /** comes back after each harvest cut (counted from the cut date) */
  repeatAfterCut: boolean;
  appliesTo: AppliesTo;
  active: boolean;
}

export function templateFits(t: Pick<TaskTemplate, "appliesTo">, cycle: CycleKind): boolean {
  if (cycle === "new") return t.appliesTo === "new";
  if (cycle === "cut_first") return t.appliesTo === "cut_first";
  if (cycle === "cut") return t.appliesTo === "cut" || t.appliesTo === "both";
  return t.appliesTo === "plant" || t.appliesTo === "both";
}

/** "หลังปลูก" / "หลังตัด" / "จากแผนปลูก" / "นับจากวันแรกที่ตัด" */
export function cycleWord(kind: CycleKind): string {
  return kind === "cut" ? "หลังตัดครบ" : kind === "cut_first" ? "นับจากวันแรกที่ตัด" : kind === "new" ? "จากวันแผนปลูก" : "หลังปลูก";
}

/** Both harvest cycles (from the last or the first cut day). */
export function isCutCycle(kind: CycleKind): boolean {
  return kind === "cut" || kind === "cut_first";
}

/** The 6 plan types tid sends to people (step 34) + other. */
export const PLAN_TYPES: { id: string; label: string; short: string; kinds: TaskKind[] }[] = [
  { id: "water", label: "แผนการให้น้ำ", short: "ให้น้ำ", kinds: ["water"] },
  { id: "stump", label: "แผนการเจียนตอ", short: "เจียนตอ", kinds: ["stump"] },
  { id: "cut", label: "แผนการตัด", short: "ตัด", kinds: ["cut", "harvest_check"] },
  { id: "fertilizer", label: "แผนการให้ปุ๋ย", short: "ให้ปุ๋ย", kinds: ["fertilizer"] },
  { id: "replant", label: "แผนการปลูกซ่อม", short: "ปลูกซ่อม", kinds: ["germination", "replant"] },
  { id: "planting", label: "ติดตามการปลูกใหม่", short: "ปลูกใหม่", kinds: ["planting"] },
  { id: "other", label: "งานอื่นๆ", short: "อื่นๆ", kinds: ["weed", "other"] },
];

export function planTypeOf(kind: TaskKind): string {
  return PLAN_TYPES.find((p) => p.kinds.includes(kind))?.id ?? "other";
}

/** Used when the step-17 SQL has not been run yet (page shows a setup notice). */
export const DEFAULT_TEMPLATES: TaskTemplate[] = [
  ["W0", "รดน้ำเตรียมแปลงก่อนปลูก", "water", 0, 0, 0],
  ["W1", "รดน้ำครั้งที่ 1", "water", 1, 0, 0],
  ["W2", "รดน้ำครั้งที่ 2", "water", 3, 2, 2],
  ["W3", "รดน้ำครั้งที่ 3", "water", 5, 2, 2],
  ["W4", "รดน้ำครั้งที่ 4", "water", 10, 2, 2],
  ["W5", "รดน้ำครั้งที่ 5", "water", 17, 2, 2],
  ["W6", "รดน้ำครั้งที่ 6", "water", 24, 2, 2],
  ["G1", "ตรวจอัตราการงอก", "germination", 30, 15, 15],
  ["R1", "ปลูกซ่อม", "replant", 37, 2, 2, "G1"],
  ["W7", "รดน้ำครั้งที่ 7", "water", 40, 2, 2],
  ["W8", "รดน้ำครั้งที่ 8", "water", 45, 2, 2],
  ["WD1", "ตรวจสอบวัชพืช", "weed", 45, 2, 2],
  ["W9", "รดน้ำครั้งที่ 9", "water", 52, 2, 2],
  ["W10", "รดน้ำครั้งที่ 10", "water", 60, 2, 2],
  ["F1", "ใส่ปุ๋ย", "fertilizer", 60, 2, 2],
  ["W11", "รดน้ำครั้งที่ 11", "water", 75, 2, 2],
  ["W12", "รดน้ำครั้งที่ 12", "water", 90, 2, 2],
  ["H1", "ตรวจความพร้อมก่อนเก็บเกี่ยว", "harvest_check", 120, 30, 30],
  ["C1", "ตัดหญ้ารอบแรก", "cut", 120, 15, 15],
].map(([code, name, kind, dayOffset, daysBefore, daysAfter, dependsOn], i) => ({
  code: code as string,
  sortOrder: (i + 1) * 10,
  name: name as string,
  kind: kind as TaskKind,
  dayOffset: dayOffset as number,
  daysBefore: daysBefore as number,
  daysAfter: daysAfter as number,
  dependsOn: (dependsOn as string | undefined) ?? null,
  repeatAfterCut: ["W3", "W4", "W5"].includes(code as string),
  appliesTo: (["W3", "W4", "W5"].includes(code as string) ? "both" : "plant") as AppliesTo,
  active: true,
}));

export const KIND_LABEL: Record<TaskKind, string> = {
  water: "รดน้ำ",
  germination: "ตรวจการงอก",
  replant: "ปลูกซ่อม",
  weed: "วัชพืช",
  fertilizer: "ใส่ปุ๋ย",
  harvest_check: "ก่อนเก็บเกี่ยว",
  stump: "เจียนตอ",
  cut: "ตัด",
  planting: "ปลูกใหม่",
  other: "อื่นๆ",
};

export interface TaskLog {
  id: string;
  plantId: string;
  subPlotId: string;
  templateCode: string;
  cycleStart: string;
  doneDate: string;
  hours: number | null;
  answer: boolean | null;
  amountKg: number | null;
  stemDiameterCm: number | null;
  stemHeightCm: number | null;
  stemsPerClump: number | null;
  note: string;
  /** marked "ข้าม" (not needed / not recorded) */
  skipped: boolean;
  createdBy: string | null;
  creatorName: string | null;
}

export interface ScheduleSubPlot {
  id: string;
  plantId: string;
  plantName: string;
  source: string;
  name: string;
  areaRai: number;
  plantingDate: string | null;
  /** latest harvest cut (only counts when after the planting date) */
  lastCutDate: string | null;
  /** step 34: planting date is a guess (old plot, month only) */
  plantingApprox?: boolean;
  /** step 34: planned date of a new planting (plot not planted yet) */
  planDate?: string | null;
  /** step 36: rai actually planted (null = whole area) */
  plantedRai?: number | null;
  /** step 36: harvest round in progress (partial cuts since the last complete round) */
  cutProgress?: { rai: number; target: number; since: string } | null;
  /** step 36: sub_plots.last_cut_date as stored (latest cut of any size) */
  lastCutAny?: string | null;
  /** step 40: first cut day of the latest harvest round (in progress, else the last complete one) */
  cutFirstDate?: string | null;
}

/** Rai the work is planned on: planted rai when set, else the plot area (step 36). */
export function workArea(sp: Pick<ScheduleSubPlot, "areaRai" | "plantedRai">): number {
  return sp.plantedRai !== null && sp.plantedRai !== undefined && sp.plantedRai > 0 ? Math.min(sp.plantedRai, sp.areaRai || sp.plantedRai) : sp.areaRai;
}

/** The cycle the calendar follows now: from planting, or from the latest cut. */
export function currentCycle(sp: ScheduleSubPlot): { start: string; kind: CycleKind } | null {
  if (!sp.plantingDate) return sp.planDate ? { start: sp.planDate, kind: "new" } : null;
  if (sp.lastCutDate && sp.lastCutDate > sp.plantingDate) return { start: sp.lastCutDate, kind: "cut" };
  return { start: sp.plantingDate, kind: "plant" };
}

/** Step 40: the cycle counted from the first day of the latest harvest round (watering after cut). */
export function firstCutCycle(sp: ScheduleSubPlot): { start: string; kind: CycleKind } | null {
  if (!sp.plantingDate) return null;
  const d = sp.cutFirstDate ?? sp.lastCutDate ?? null;
  return d && d > sp.plantingDate ? { start: d, kind: "cut_first" } : null;
}

/** Every cycle a plot follows now (main cycle + the first-cut-day cycle). */
export function plotCycles(sp: ScheduleSubPlot): { start: string; kind: CycleKind }[] {
  return [currentCycle(sp), firstCutCycle(sp)].filter(Boolean) as { start: string; kind: CycleKind }[];
}

/** upcoming = not yet in its window, due = inside the window, overdue = window passed */
export type TaskStatus = "done" | "due" | "overdue" | "upcoming";

export interface ScheduledTask {
  key: string;
  template: TaskTemplate;
  subPlot: ScheduleSubPlot;
  cycleStart: string;
  cycleKind: CycleKind;
  dueDate: string;
  windowStart: string;
  windowEnd: string;
  /** days from today to the due date (negative = in the past) */
  daysToDue: number;
  status: TaskStatus;
  log: TaskLog | null;
  /** who this task was assigned to (step 32), null = not assigned */
  assignment: TaskAssignment | null;
  /** step 33/34: latest report of this task (for links to the report, activity, map) */
  report: { date: string; activityGroupId: string | null; result: string } | null;
}

/** Step 32: a task (sub-plot × template × cycle) assigned to one user. */
export interface TaskAssignment {
  id: string;
  subPlotId: string;
  templateCode: string;
  cycleStart: string;
  assigneeId: string;
  assigneeName: string;
  assignedBy: string | null;
  note: string;
  assignedAt: string;
  notifiedAt: string | null;
  notifyError: string | null;
}

/** A sub-plot's cycle is followed until the last window closes (120 + 30 days). */
export function cycleLength(templates: TaskTemplate[]): number {
  return Math.max(0, ...templates.map((t) => t.dayOffset + t.daysAfter));
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Expands templates × planted sub-plots into dated tasks for the current cycle.
 * Conditional tasks (e.g. replant) only appear once their parent was answered "no".
 */
export function buildSchedule(
  templates: TaskTemplate[],
  subPlots: ScheduleSubPlot[],
  logs: TaskLog[],
  today: string,
  assignments: TaskAssignment[] = [],
  reports: { subPlotId: string; templateCode: string; cycleStart: string; date: string; activityGroupId: string | null; result: string }[] = [],
): ScheduledTask[] {
  const logIndex = new Map<string, TaskLog>();
  for (const l of logs) logIndex.set(`${l.subPlotId}|${l.templateCode}|${l.cycleStart}`, l);
  const assignIndex = new Map<string, TaskAssignment>();
  for (const a of assignments) assignIndex.set(`${a.subPlotId}|${a.templateCode}|${a.cycleStart}`, a);
  const reportIndex = new Map<string, (typeof reports)[number]>();
  for (const r of [...reports].sort((a, b) => a.date.localeCompare(b.date))) reportIndex.set(`${r.subPlotId}|${r.templateCode}|${r.cycleStart}`, r);
  const byCycle: Record<CycleKind, TaskTemplate[]> = {
    plant: templates.filter((t) => templateFits(t, "plant")),
    cut: templates.filter((t) => templateFits(t, "cut")),
    new: templates.filter((t) => templateFits(t, "new")),
    cut_first: templates.filter((t) => templateFits(t, "cut_first")),
  };
  const lengths = {
    plant: cycleLength(byCycle.plant),
    cut: cycleLength(byCycle.cut),
    new: cycleLength(byCycle.new),
    // a missed watering after cut stays overdue while the cut cycle runs
    cut_first: Math.max(cycleLength(byCycle.cut_first), cycleLength(byCycle.cut)),
  };
  const out: ScheduledTask[] = [];

  for (const sp of subPlots)
   for (const cycle of plotCycles(sp)) {
    const start = cycle.start;
    // Cycle finished: only an unfinished cut stays (overdue until the plot is cut).
    // A planned new planting stays until it is planted. A done task of a finished cycle is not shown.
    const finished = cycle.kind !== "new" && daysBetween(start, today) > lengths[cycle.kind];

    for (const t of byCycle[cycle.kind]) {
      if (finished && (t.kind !== "cut" || cycle.kind === "cut_first")) continue;
      const log = logIndex.get(`${sp.id}|${t.code}|${start}`) ?? null;
      if (t.dependsOn && !log) {
        const parent = logIndex.get(`${sp.id}|${t.dependsOn}|${start}`);
        if (!parent || parent.answer !== false) continue;
      }
      const dueDate = addDays(start, t.dayOffset);
      const windowStart = addDays(dueDate, -t.daysBefore);
      const windowEnd = addDays(dueDate, t.daysAfter);
      let status: TaskStatus;
      if (log) status = "done";
      else if (today > windowEnd) status = "overdue";
      else if (today >= windowStart) status = "due";
      else status = "upcoming";

      out.push({
        key: `${sp.id}|${t.code}`,
        template: t,
        subPlot: sp,
        cycleStart: start,
        cycleKind: cycle.kind,
        dueDate,
        windowStart,
        windowEnd,
        daysToDue: daysBetween(today, dueDate),
        status,
        log,
        assignment: assignIndex.get(`${sp.id}|${t.code}|${start}`) ?? null,
        report: (() => {
          const r = reportIndex.get(`${sp.id}|${t.code}|${start}`);
          return r ? { date: r.date, activityGroupId: r.activityGroupId, result: r.result } : null;
        })(),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

interface TemplateRow {
  code: string;
  sort_order: number;
  name: string;
  kind: TaskKind;
  day_offset: number;
  days_before: number;
  days_after: number;
  depends_on: string | null;
  active: boolean;
  repeat_after_cut?: boolean;
  applies_to?: AppliesTo | null;
}

export interface CropTaskData {
  today: string;
  /** false = step-17 SQL not run yet */
  ready: boolean;
  /** false = step-17b SQL (cut cycles) not run yet */
  cutReady: boolean;
  /** false = step-32 SQL (task assignments) not run yet */
  assignReady: boolean;
  templates: TaskTemplate[];
  /** every template incl. inactive (owner settings) */
  allTemplates: TaskTemplate[];
  /** false = step-34 SQL not run yet */
  planTypesReady: boolean;
  /** false = step-36 SQL (sub_plots.planted_rai) not run yet */
  plantedReady?: boolean;
  subPlots: ScheduleSubPlot[];
  tasks: ScheduledTask[];
}

/** sub_plots columns used by the calendar (steps 17b, 36 add the optional ones). */
const SUB_PLOT_COLUMNS = "id, plant_id, name, area_rai, planting_date, last_cut_date, planting_date_approx, planting_plan_date, planted_rai";

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Loads templates, sub-plots and logs with any Supabase client (user or service key). */
export async function loadCropTasks(
  supabase: SupabaseClient,
  opts: { today: string; plantId?: string | null },
): Promise<CropTaskData> {
  // Templates, sub-plots and plants in one parallel round trip.
  // Sub-plots: only the columns the calendar needs (not the large map outline);
  // falls back to "*" when an optional column's SQL step has not been run yet.
  const spSelect = (cols: string) => {
    let q = supabase.from("sub_plots").select(cols).order("name");
    if (opts.plantId) q = q.eq("plant_id", opts.plantId);
    return q;
  };
  const [tplRes, spFirst, plantRes] = await Promise.all([
    supabase.from("crop_task_templates").select("*").order("sort_order"),
    spSelect(SUB_PLOT_COLUMNS),
    supabase.from("plants").select("*"),
  ]);
  const spRes = spFirst.error ? await spSelect("*") : spFirst;
  const ready = !tplRes.error;
  const allTemplates: TaskTemplate[] = ready
    ? ((tplRes.data ?? []) as TemplateRow[])
        .map((r) => ({
          code: r.code,
          sortOrder: Number(r.sort_order),
          name: r.name,
          kind: r.kind,
          dayOffset: Number(r.day_offset),
          daysBefore: Number(r.days_before),
          daysAfter: Number(r.days_after),
          dependsOn: r.depends_on,
          repeatAfterCut: Boolean(r.repeat_after_cut),
          appliesTo: r.applies_to ?? (r.repeat_after_cut ? "both" : "plant"),
          active: Boolean(r.active),
        }))
    : DEFAULT_TEMPLATES;
  const templates = allTemplates.filter((t) => t.active);

  if (spRes.error) throw new Error(`โหลดแปลงย่อยไม่สำเร็จ: ${spRes.error.message}`);
  const plantInfo = new Map<string, { name: string; source: string | null }>();
  for (const p of (plantRes.data ?? []) as { id: string; name: string; source?: string | null }[])
    plantInfo.set(p.id, { name: p.name, source: p.source ?? null });

  type SpRow = {
    id: string;
    plant_id: string;
    name: string;
    area_rai: number;
    planting_date: string | null;
    last_cut_date?: string | null;
    planting_date_approx?: boolean | null;
    planting_plan_date?: string | null;
    planted_rai?: number | string | null;
  };
  const subPlots: ScheduleSubPlot[] = ((spRes.data ?? []) as unknown as SpRow[]).map((r) => {
    const p = plantInfo.get(r.plant_id);
    return {
      id: r.id,
      plantId: r.plant_id,
      plantName: p?.name ?? "",
      source: p?.source || p?.name || "",
      name: r.name,
      areaRai: Number(r.area_rai) || 0,
      plantingDate: r.planting_date ? String(r.planting_date).slice(0, 10) : null,
      lastCutDate: r.last_cut_date ? String(r.last_cut_date).slice(0, 10) : null,
      plantingApprox: Boolean(r.planting_date_approx),
      planDate: r.planting_plan_date ? String(r.planting_plan_date).slice(0, 10) : null,
      plantedRai: r.planted_rai === null || r.planted_rai === undefined || r.planted_rai === "" ? null : Number(r.planted_rai),
      lastCutAny: r.last_cut_date ? String(r.last_cut_date).slice(0, 10) : null,
    };
  });
  await applyCutRounds(supabase, subPlots, tplRes.error ? DEFAULT_TEMPLATES : allTemplates);
  subPlots.sort((a, b) => a.source.localeCompare(b.source, "th") || a.name.localeCompare(b.name, "th", { numeric: true }));

  // Speed-up: assignments, reports and logs no longer wait for each other
  // (was 5 round trips one after another, now 2: the three lists, then one name lookup).
  const starts = [...new Set(subPlots.flatMap((s) => plotCycles(s).map((c) => c.start)))];
  const noRows = Promise.resolve({ data: [] as Record<string, unknown>[], error: null });
  let aq = supabase.from("crop_task_assignments").select("*");
  aq = starts.length ? aq.in("cycle_start", starts) : aq.limit(1);
  if (opts.plantId) aq = aq.eq("plant_id", opts.plantId);
  let rq = supabase.from("crop_task_reports").select("sub_plot_id, template_code, cycle_start, report_date, activity_group_id, result").eq("kind", "plan").in("cycle_start", starts);
  if (opts.plantId) rq = rq.eq("plant_id", opts.plantId);
  let lq = supabase.from("crop_task_logs").select("*").in("cycle_start", starts);
  if (opts.plantId) lq = lq.eq("plant_id", opts.plantId);
  const [aRes, rRes, lRes] = await Promise.all([aq, starts.length ? rq : noRows, ready && starts.length ? lq : noRows]);

  const assignReady = !aRes.error;
  const aRows = starts.length && !aRes.error ? ((aRes.data ?? []) as Record<string, unknown>[]) : [];
  const logRows = lRes.error ? [] : ((lRes.data ?? []) as Record<string, unknown>[]);
  const personIds = [
    ...new Set([...aRows.map((r) => String(r.assignee_id)), ...(logRows.map((r) => r.created_by).filter(Boolean) as string[])]),
  ];
  const names = new Map<string, string>();
  if (personIds.length) {
    const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", personIds);
    for (const p of (profs ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name);
  }
  const assignments: TaskAssignment[] = aRows.map((r) => ({
    id: String(r.id),
    subPlotId: String(r.sub_plot_id),
    templateCode: String(r.template_code),
    cycleStart: String(r.cycle_start).slice(0, 10),
    assigneeId: String(r.assignee_id),
    assigneeName: names.get(String(r.assignee_id)) || "ผู้ใช้",
    assignedBy: (r.assigned_by as string | null) ?? null,
    note: String(r.note ?? ""),
    assignedAt: String(r.assigned_at ?? ""),
    notifiedAt: (r.notified_at as string | null) ?? null,
    notifyError: (r.notify_error as string | null) ?? null,
  }));
  const reportRows: Parameters<typeof buildSchedule>[5] = rRes.error
    ? []
    : ((rRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
        subPlotId: String(r.sub_plot_id),
        templateCode: String(r.template_code),
        cycleStart: String(r.cycle_start).slice(0, 10),
        date: String(r.report_date).slice(0, 10),
        activityGroupId: (r.activity_group_id as string | null) ?? null,
        result: String(r.result),
      }));
  const logs: TaskLog[] = logRows.map((r) => ({
    id: String(r.id),
    plantId: String(r.plant_id),
    subPlotId: String(r.sub_plot_id),
    templateCode: String(r.template_code),
    cycleStart: String(r.cycle_start).slice(0, 10),
    doneDate: String(r.done_date).slice(0, 10),
    hours: num(r.hours),
    answer: r.answer === null || r.answer === undefined ? null : Boolean(r.answer),
    amountKg: num(r.amount_kg),
    stemDiameterCm: num(r.stem_diameter_cm),
    stemHeightCm: num(r.stem_height_cm),
    stemsPerClump: num(r.stems_per_clump),
    note: String(r.note ?? ""),
    skipped: Boolean(r.skipped),
    createdBy: (r.created_by as string | null) ?? null,
    creatorName: r.created_by ? names.get(String(r.created_by)) ?? null : null,
  }));

  const firstTpl = ((tplRes.data ?? []) as TemplateRow[])[0];
  return {
    today: opts.today,
    ready,
    cutReady: ready && Boolean(firstTpl && "repeat_after_cut" in firstTpl),
    assignReady,
    planTypesReady: ready && Boolean(firstTpl && "applies_to" in firstTpl),
    plantedReady: Boolean(spRes.data?.[0] && "planted_rai" in (spRes.data[0] as object)),
    templates,
    allTemplates,
    subPlots,
    tasks: buildSchedule(templates, subPlots, logs, opts.today, assignments, reportRows),
  };
}

/** Short Thai summary of what was recorded, e.g. "2 ชม." or "ผ่าน". */
export function logSummary(kind: TaskKind, log: TaskLog): string {
  if (log.skipped) return "ข้าม";
  const fmt = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 }).format(n);
  switch (kind) {
    case "water":
      return log.hours !== null ? `${fmt(log.hours)} ชม.` : "ทำแล้ว";
    case "germination":
      return log.answer === false ? "ไม่ผ่าน" : "ผ่าน";
    case "replant":
      return log.answer === false ? "ไม่ได้ปลูกซ่อม" : "ปลูกซ่อมแล้ว";
    case "weed":
      return log.answer ? "มีวัชพืช ต้องกำจัด" : "ไม่มีวัชพืช";
    case "fertilizer":
      return log.answer === false ? "ไม่ได้ใส่" : log.amountKg !== null ? `ใส่แล้ว ${fmt(log.amountKg)} กก.` : "ใส่แล้ว";
    case "harvest_check": {
      const parts = [
        log.stemDiameterCm !== null ? `ลำต้น ${fmt(log.stemDiameterCm)} ซม.` : "",
        log.stemHeightCm !== null ? `สูง ${fmt(log.stemHeightCm)} ซม.` : "",
        log.stemsPerClump !== null ? `${fmt(log.stemsPerClump)} ต้น/กอ` : "",
      ].filter(Boolean);
      return parts.join(" · ") || "ตรวจแล้ว";
    }
    case "stump":
      return "เจียนตอแล้ว";
    case "cut":
      return "ตัดแล้ว";
    case "planting":
      return "ปลูกแล้ว";
    default:
      return "ทำแล้ว";
  }
}

/**
 * Step 36: the calendar's "last cut" = the latest cut that completed the planted area.
 * Cut rai comes from harvest activities (deliveries → stage 3, step 24b) and calendar cut reports.
 * A last_cut_date set later than every recorded cut (the "บันทึกการตัด" button) still counts as a full cut.
 */
async function applyCutRounds(supabase: SupabaseClient, subPlots: ScheduleSubPlot[], templates: TaskTemplate[]): Promise<void> {
  const planted = subPlots.filter((s) => s.plantingDate);
  if (!planted.length) return;
  const ids = planted.map((s) => s.id);
  const cutCodes = templates.filter((t) => t.kind === "cut").map((t) => t.code);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const events = new Map<string, CutEvent[]>();
  const add = (id: string, e: CutEvent) => events.set(id, [...(events.get(id) ?? []), e]);
  try {
    const res = await Promise.all(
      chunks.flatMap((c) => [
        supabase.from("activities").select("sub_plot_id, actual_date, actual_rai").eq("stage_index", 3).in("sub_plot_id", c).not("actual_date", "is", null).limit(5000),
        cutCodes.length
          ? supabase.from("crop_task_reports").select("sub_plot_id, report_date, actual_rai, result").eq("kind", "plan").in("template_code", cutCodes).in("result", ["done", "partial"]).in("sub_plot_id", c)
          : Promise.resolve({ data: [], error: null }),
      ]),
    );
    if (res[0]?.error) return; // keep the stored last_cut_date
    for (let i = 0; i < res.length; i += 2) {
      for (const r of (res[i].data ?? []) as { sub_plot_id: string; actual_date: string; actual_rai: number | string | null }[])
        add(r.sub_plot_id, { date: String(r.actual_date).slice(0, 10), rai: r.actual_rai === null ? null : Number(r.actual_rai) });
      if (!res[i + 1].error)
        for (const r of (res[i + 1].data ?? []) as { sub_plot_id: string; report_date: string; actual_rai: number | string | null; result: string }[])
          add(r.sub_plot_id, { date: String(r.report_date).slice(0, 10), rai: r.actual_rai === null ? (r.result === "done" ? null : 0) : Number(r.actual_rai) });
    }
  } catch {
    return;
  }
  for (const sp of planted) {
    const list = (events.get(sp.id) ?? []).filter((e) => e.date > sp.plantingDate!);
    if (!list.length) continue; // nothing recorded with rai: keep last_cut_date as before
    const latest = list.reduce((m, e) => (e.date > m ? e.date : m), "");
    if (sp.lastCutAny && sp.lastCutAny > latest) list.push({ date: sp.lastCutAny, rai: null });
    const st = cutRounds(list, workArea(sp));
    sp.lastCutDate = st.lastFull;
    sp.cutFirstDate = st.currentSince ?? st.lastFullStart;
    sp.cutProgress = st.currentRai > 0 && st.currentSince ? { rai: st.currentRai, target: st.target, since: st.currentSince } : null;
  }
}
