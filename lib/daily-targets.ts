/**
 * Step 57: daily targets (เป้ารายวัน) for the daily report.
 * Targets = the day plan (แผนรายวัน) of each date: tasks by area with a quantity, plus calendar tasks put in that plan.
 * Actual  = the team's report on that task (รายงานผล / งานวันนี้); for cut targets with no report, the tons / rai
 *           on that day's delivery notes for the same plot.
 * Also builds a 7-day mini Gantt (3 days back → 3 days ahead) per task + main plot (A1, B7 …).
 * Server only.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { planTypeOf, type TaskKind } from "@/lib/crop-tasks";
import type { DayExtra, DayPlanned } from "@/lib/day-plan";
import { extraWho } from "@/lib/day-plan";
import { isStumpTask, tillageTypeOf } from "@/lib/work-areas";
import { plotGroupOf } from "@/lib/plot-links";

export type TargetStatus = "done" | "partial" | "moved" | "skipped" | "none" | "plan";

export interface OpsTarget {
  id: string;
  date: string;
  planType: string;
  task: string;
  plantId: string;
  plantName: string;
  subPlotIds: string[];
  /** plot name, or "" when the target is for the whole Plant */
  plot: string;
  who: string;
  unit: string;
  target: number | null;
  actual: number | null;
  status: TargetStatus;
  cause: string;
  note: string;
  movedTo: string | null;
  /** actual came from delivery notes, not from a report */
  fromDelivery: boolean;
}

export interface OpsGanttRow {
  key: string;
  planType: string;
  label: string;
  /** one per day of DailyTargets.days; "" = nothing planned that day */
  cells: ("" | Exclude<TargetStatus, "none" | "skipped"> | "missed")[];
  tag: string;
  tagTone: "ok" | "late" | "wait";
}

export interface DailyTargets {
  /** targets of the report date */
  today: OpsTarget[];
  score: { total: number; done: number; partial: number; missed: number; tonsTarget: number; tonsActual: number };
  days: string[];
  gantt: OpsGanttRow[];
  /** a day plan exists for the report date */
  hasPlan: boolean;
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export const addDays = (iso: string, k: number) => {
  const t = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};

const typeFromName = (name: string): string => {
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
};

type ReportRow = {
  report_date: string;
  sub_plot_id: string | null;
  template_code: string | null;
  day_extra_id: string | null;
  result: string;
  plan_rai: unknown;
  actual_rai: unknown;
  actual_qty: unknown;
  qty_unit: string | null;
  delay_cause?: string | null;
  note: string | null;
  moved_to: string | null;
};

/** Combine the reports of one target into one status + actual figure. */
function fromReports(list: ReportRow[], unit: string, target: number | null) {
  const results = list.map((r) => r.result);
  let status: TargetStatus = results.includes("partial")
    ? "partial"
    : results.includes("done")
      ? results.every((x) => x === "done") ? "done" : "partial"
      : results.includes("moved") ? "moved" : "skipped";
  const worked = list.filter((r) => r.result === "done" || r.result === "partial");
  let actual: number | null = null;
  const qtys = worked.filter((r) => num(r.actual_qty) !== null && (!unit || !r.qty_unit || r.qty_unit === unit)).map((r) => num(r.actual_qty)!);
  if (qtys.length) actual = qtys.reduce((s, v) => s + v, 0);
  else if (unit === "ไร่" || !unit) {
    const rais = worked.map((r) => num(r.actual_rai) ?? (r.result === "done" ? num(r.plan_rai) : null)).filter((v): v is number => v !== null);
    if (rais.length) actual = rais.reduce((s, v) => s + v, 0);
  }
  // a quantity target is "achieved" only when the quantity is reached (95% or more)
  if (target && target > 0 && actual !== null && (status === "done" || status === "partial")) status = actual >= target * 0.95 ? "done" : "partial";
  return {
    status,
    actual,
    cause: [...new Set(list.map((r) => String(r.delay_cause ?? "").trim()).filter(Boolean))].join(", "),
    note: [...new Set(list.map((r) => String(r.note ?? "").replace(/^สาเหตุ:\s*/, "").trim()).filter(Boolean))].join(" · "),
    movedTo: list.find((r) => r.moved_to)?.moved_to?.slice(0, 10) ?? null,
  };
}

export async function loadDailyTargets(
  db: SupabaseClient,
  date: string,
  opts: { plantName: (id: string) => string; kindOf: Map<string, TaskKind> },
): Promise<DailyTargets> {
  const from = addDays(date, -3);
  const to = addDays(date, 3);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const empty: DailyTargets = { today: [], score: { total: 0, done: 0, partial: 0, missed: 0, tonsTarget: 0, tonsActual: 0 }, days, gantt: [], hasPlan: false };

  const planRes = await db.from("crop_day_plans").select("plan_date, extras, planned").gte("plan_date", from).lte("plan_date", to);
  if (planRes.error) return empty;
  const plans = (planRes.data ?? []) as { plan_date: string; extras: DayExtra[] | null; planned: DayPlanned[] | null }[];
  if (!plans.length) return empty;

  const plotIds = new Set<string>();
  for (const p of plans) {
    for (const x of p.extras ?? []) if (x.sub_plot_id) plotIds.add(x.sub_plot_id);
    for (const x of p.planned ?? []) {
      const sp = String(x.key ?? "").split("|")[0];
      if (sp) plotIds.add(sp);
    }
  }
  const [spRes, repRes, harvRes] = await Promise.all([
    plotIds.size ? db.from("sub_plots").select("id, name, plant_id").in("id", [...plotIds]) : Promise.resolve({ data: [], error: null }),
    db.from("crop_task_reports").select("*").gte("report_date", from).lte("report_date", date).limit(5000),
    db.from("activities").select("plant_id, sub_plot_id, actual_date, tons, actual_rai").not("delivery_id", "is", null).gte("actual_date", from).lte("actual_date", date).limit(5000),
  ]);
  const plots = new Map(((spRes.data ?? []) as { id: string; name: string; plant_id: string }[]).map((r) => [r.id, r]));
  const reports = (repRes.error ? [] : repRes.data ?? []) as ReportRow[];
  const harvest = (harvRes.error ? [] : harvRes.data ?? []) as { plant_id: string; sub_plot_id: string | null; actual_date: string; tons: unknown; actual_rai: unknown }[];

  const targets: OpsTarget[] = [];
  for (const p of plans) {
    const d = String(p.plan_date).slice(0, 10);
    const future = d > date;
    const dayReports = reports.filter((r) => String(r.report_date).slice(0, 10) === d);
    // tasks by area (มอบหมายงานตามพื้นที่)
    for (const x of p.extras ?? []) {
      const sp = x.sub_plot_id ? plots.get(x.sub_plot_id) : undefined;
      const planType = x.plan_type || typeFromName(x.task_name);
      const unit = x.unit || "";
      const target = num(x.qty);
      const t: OpsTarget = {
        id: `${d}|${x.id}`,
        date: d,
        planType,
        task: x.task_name,
        plantId: x.plant_id,
        plantName: opts.plantName(x.plant_id),
        subPlotIds: x.sub_plot_id ? [x.sub_plot_id] : [],
        plot: sp?.name ?? "",
        who: extraWho(x),
        unit,
        target,
        actual: null,
        status: future ? "plan" : "none",
        cause: "",
        note: "",
        movedTo: null,
        fromDelivery: false,
      };
      if (!future) {
        const mine = dayReports.filter((r) => r.day_extra_id === x.id);
        if (mine.length) Object.assign(t, fromReports(mine, unit, target));
        else if (planType === "cut" && (unit === "ตัน" || unit === "ไร่")) {
          const rows = harvest.filter((h) => String(h.actual_date).slice(0, 10) === d && (x.sub_plot_id ? h.sub_plot_id === x.sub_plot_id : h.plant_id === x.plant_id));
          if (rows.length) {
            const v = rows.reduce((s, h) => s + (num(unit === "ตัน" ? h.tons : h.actual_rai) ?? 0), 0);
            t.actual = Math.round(v * 100) / 100;
            t.fromDelivery = true;
            t.status = target && target > 0 ? (v >= target * 0.95 ? "done" : v > 0 ? "partial" : "none") : v > 0 ? "done" : "none";
          }
        }
      }
      targets.push(t);
    }
    // calendar tasks put in the day plan
    for (const x of p.planned ?? []) {
      const [spId, code] = String(x.key ?? "").split("|");
      const sp = spId ? plots.get(spId) : undefined;
      const kind = code ? opts.kindOf.get(code) : undefined;
      const planType = kind ? planTypeOf(kind) : typeFromName(x.task_name);
      const t: OpsTarget = {
        id: `${d}|${x.key}`,
        date: d,
        planType,
        task: x.task_name,
        plantId: sp?.plant_id ?? "",
        plantName: sp ? opts.plantName(sp.plant_id) : String(x.where ?? "").split(" · ")[0],
        subPlotIds: spId ? [spId] : [],
        plot: sp?.name ?? String(x.where ?? "").split(" · ")[1] ?? "",
        who: x.assignee_name ?? "",
        unit: "ไร่",
        target: null,
        actual: null,
        status: future ? "plan" : "none",
        cause: "",
        note: "",
        movedTo: null,
        fromDelivery: false,
      };
      if (!future) {
        const mine = dayReports.filter((r) => r.sub_plot_id === spId && r.template_code === code);
        if (mine.length) {
          const planRai = mine.map((r) => num(r.plan_rai)).find((v) => v !== null) ?? null;
          t.target = planRai;
          Object.assign(t, fromReports(mine, "ไร่", planRai));
        }
      }
      targets.push(t);
    }
  }

  const today = targets
    .filter((t) => t.date === date)
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.plantName.localeCompare(b.plantName) || a.plot.localeCompare(b.plot));
  const done = today.filter((t) => t.status === "done").length;
  const partial = today.filter((t) => t.status === "partial").length;
  const score = {
    total: today.length,
    done,
    partial,
    missed: today.length - done - partial,
    tonsTarget: today.filter((t) => t.unit === "ตัน").reduce((s, t) => s + (t.target ?? 0), 0),
    tonsActual: today.filter((t) => t.unit === "ตัน").reduce((s, t) => s + (t.actual ?? 0), 0),
  };

  // ---- 7-day mini Gantt: one row per plan type + main plot (A1, B7 …), or per Plant when no plot
  const rows = new Map<string, { planType: string; group: string; byDay: Map<string, OpsTarget[]> }>();
  for (const t of targets) {
    const group = plotGroupOf(t.plot) ?? (t.plot || t.plantName || "ทั้ง Plant");
    const key = `${t.planType}|${t.plantId}|${group}`;
    const r = rows.get(key) ?? { planType: t.planType, group, byDay: new Map<string, OpsTarget[]>() };
    r.byDay.set(t.date, [...(r.byDay.get(t.date) ?? []), t]);
    rows.set(key, r);
  }
  const gantt: OpsGanttRow[] = [];
  for (const [key, r] of rows) {
    const cells = days.map((d): OpsGanttRow["cells"][number] => {
      const list = r.byDay.get(d);
      if (!list?.length) return "";
      if (d > date) return "plan";
      if (list.every((t) => t.status === "done")) return "done";
      if (list.some((t) => t.status === "done" || t.status === "partial")) return "partial";
      if (list.some((t) => t.status === "moved")) return "moved";
      return "missed";
    });
    const past = cells.filter((c, i) => c && days[i] <= date);
    const bad = past.filter((c) => c !== "done").length;
    const lastPast = [...past].reverse()[0];
    const tag = !past.length ? "รอทำ" : lastPast === "moved" ? "เลื่อน" : bad === 0 ? "ตามแผน" : `ช้า ${bad} วัน`;
    gantt.push({ key, planType: r.planType, label: r.group, cells, tag, tagTone: !past.length ? "wait" : bad === 0 ? "ok" : "late" });
  }
  const todayIdx = days.indexOf(date);
  gantt.sort(
    (a, b) =>
      Number(!a.cells[todayIdx]) - Number(!b.cells[todayIdx]) ||
      PLAN_ORDER.indexOf(a.planType) - PLAN_ORDER.indexOf(b.planType) ||
      a.label.localeCompare(b.label),
  );

  return { today, score, days, gantt: gantt.slice(0, 14), hasPlan: plans.some((p) => String(p.plan_date).slice(0, 10) === date) };
}

const ORDER: TargetStatus[] = ["none", "skipped", "moved", "partial", "done", "plan"];
const PLAN_ORDER = ["cut", "water", "stump", "fertilizer", "replant", "planting", "disc3", "disc7", "rotary", "soil", "other"];
