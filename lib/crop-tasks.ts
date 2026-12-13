import type { SupabaseClient } from "@supabase/supabase-js";
import { daysBetween } from "@/lib/format";

export type TaskKind = "water" | "germination" | "replant" | "weed" | "fertilizer" | "harvest_check";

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
}));

export const KIND_LABEL: Record<TaskKind, string> = {
  water: "รดน้ำ",
  germination: "ตรวจการงอก",
  replant: "ปลูกซ่อม",
  weed: "วัชพืช",
  fertilizer: "ใส่ปุ๋ย",
  harvest_check: "ก่อนเก็บเกี่ยว",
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
}

/** The cycle the calendar follows now: from planting, or from the latest cut. */
export function currentCycle(sp: ScheduleSubPlot): { start: string; kind: "plant" | "cut" } | null {
  if (!sp.plantingDate) return null;
  if (sp.lastCutDate && sp.lastCutDate > sp.plantingDate) return { start: sp.lastCutDate, kind: "cut" };
  return { start: sp.plantingDate, kind: "plant" };
}

/** upcoming = not yet in its window, due = inside the window, overdue = window passed */
export type TaskStatus = "done" | "due" | "overdue" | "upcoming";

export interface ScheduledTask {
  key: string;
  template: TaskTemplate;
  subPlot: ScheduleSubPlot;
  cycleStart: string;
  cycleKind: "plant" | "cut";
  dueDate: string;
  windowStart: string;
  windowEnd: string;
  /** days from today to the due date (negative = in the past) */
  daysToDue: number;
  status: TaskStatus;
  log: TaskLog | null;
  /** who this task was assigned to (step 32), null = not assigned */
  assignment: TaskAssignment | null;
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
): ScheduledTask[] {
  const logIndex = new Map<string, TaskLog>();
  for (const l of logs) logIndex.set(`${l.subPlotId}|${l.templateCode}|${l.cycleStart}`, l);
  const assignIndex = new Map<string, TaskAssignment>();
  for (const a of assignments) assignIndex.set(`${a.subPlotId}|${a.templateCode}|${a.cycleStart}`, a);
  const cutTemplates = templates.filter((t) => t.repeatAfterCut);
  const lengths = { plant: cycleLength(templates), cut: cycleLength(cutTemplates) };
  const out: ScheduledTask[] = [];

  for (const sp of subPlots) {
    const cycle = currentCycle(sp);
    if (!cycle) continue;
    const start = cycle.start;
    if (daysBetween(start, today) > lengths[cycle.kind]) continue; // cycle finished

    for (const t of cycle.kind === "cut" ? cutTemplates : templates) {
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
  subPlots: ScheduleSubPlot[];
  tasks: ScheduledTask[];
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Loads templates, sub-plots and logs with any Supabase client (user or service key). */
export async function loadCropTasks(
  supabase: SupabaseClient,
  opts: { today: string; plantId?: string | null },
): Promise<CropTaskData> {
  let spQuery = supabase.from("sub_plots").select("*").order("name");
  if (opts.plantId) spQuery = spQuery.eq("plant_id", opts.plantId);
  // Templates, sub-plots and plants in one parallel round trip.
  const [tplRes, spRes, plantRes] = await Promise.all([
    supabase.from("crop_task_templates").select("*").order("sort_order"),
    spQuery,
    supabase.from("plants").select("*"),
  ]);
  const ready = !tplRes.error;
  const templates: TaskTemplate[] = ready
    ? ((tplRes.data ?? []) as TemplateRow[])
        .filter((r) => r.active)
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
        }))
    : DEFAULT_TEMPLATES;

  if (spRes.error) throw new Error(`โหลดแปลงย่อยไม่สำเร็จ: ${spRes.error.message}`);
  const plantInfo = new Map<string, { name: string; source: string | null }>();
  for (const p of (plantRes.data ?? []) as { id: string; name: string; source?: string | null }[])
    plantInfo.set(p.id, { name: p.name, source: p.source ?? null });

  type SpRow = { id: string; plant_id: string; name: string; area_rai: number; planting_date: string | null; last_cut_date?: string | null };
  const subPlots: ScheduleSubPlot[] = ((spRes.data ?? []) as SpRow[]).map((r) => {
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
    };
  });
  subPlots.sort((a, b) => a.source.localeCompare(b.source, "th") || a.name.localeCompare(b.name, "th", { numeric: true }));

  let logs: TaskLog[] = [];
  let assignments: TaskAssignment[] = [];
  let assignReady = false;
  const starts = [...new Set(subPlots.map((s) => currentCycle(s)?.start).filter(Boolean))] as string[];
  {
    let aq = supabase.from("crop_task_assignments").select("*");
    aq = starts.length ? aq.in("cycle_start", starts) : aq.limit(1);
    if (opts.plantId) aq = aq.eq("plant_id", opts.plantId);
    const { data, error } = await aq;
    assignReady = !error;
    const rows = starts.length && !error ? ((data ?? []) as Record<string, unknown>[]) : [];
    const ids = [...new Set(rows.map((r) => String(r.assignee_id)))];
    const names = new Map<string, string>();
    if (ids.length) {
      const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      for (const p of (profs ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name);
    }
    assignments = rows.map((r) => ({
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
  }
  if (ready) {
    if (starts.length) {
      let q = supabase.from("crop_task_logs").select("*").in("cycle_start", starts);
      if (opts.plantId) q = q.eq("plant_id", opts.plantId);
      const { data } = await q;
      const rows = (data ?? []) as Record<string, unknown>[];
      const creatorIds = [...new Set(rows.map((r) => r.created_by).filter(Boolean))] as string[];
      const names = new Map<string, string>();
      if (creatorIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", creatorIds);
        for (const p of (profs ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name);
      }
      logs = rows.map((r) => ({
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
    }
  }

  const firstTpl = ((tplRes.data ?? []) as TemplateRow[])[0];
  return {
    today: opts.today,
    ready,
    cutReady: ready && Boolean(firstTpl && "repeat_after_cut" in firstTpl),
    assignReady,
    templates,
    subPlots,
    tasks: buildSchedule(templates, subPlots, logs, opts.today, assignments),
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
  }
}
