/**
 * Step 29: ตัวกรองและการคำนวณของหน้า "ความคืบหน้าแปลง & กิจกรรม"
 * ทุกตัวเลขคำนวณจากข้อมูลที่โหลดมาแล้ว (กิจกรรม ใบส่งมอบ ค่าใช้จ่าย ปฏิทินงาน) ไม่มีค่าตายตัว
 * กติกา: ไม่รวมหน่วยต่างกัน · ตัวหารเป็น 0 → null (แสดง N/A) · ปัดเศษตอนแสดงผลเท่านั้น
 */
import type { ActivitiesData, ActivityEntry, ActivityExpense, CutLogRow } from "@/lib/activities";
import { isWateringTask } from "@/lib/watering";
import { daysBetween } from "@/lib/format";
import { REPAIR_STAGE, STAGES } from "@/lib/constants";

// ---------------------------------------------------------------- ตัวกรอง

export type DatePreset = "" | "today" | "week" | "month" | "year" | "custom";
/** สถานะที่คำนวณได้: done เสร็จ · overdue เลยวันแผนแล้วยังไม่เสร็จ (หรือบันทึกว่าล่าช้า) · planned ยังไม่เริ่ม · active กำลังทำ */
export type DerivedStatus = "done" | "overdue" | "planned" | "active" | "hold" | "cancelled";

export interface ActFilters {
  search: string;
  preset: DatePreset;
  from: string;
  to: string;
  subPlot: string;
  stage: string;
  task: string;
  /** "" | DerivedStatus | "next" (งานที่ต้องทำถัดไป) | สถานะเดิมในฐานข้อมูล ("db:เสร็จสิ้น") */
  status: string;
  creator: string;
  /** Step 29b */
  responsible: string;
  contractor: string;
  source: "" | "manual" | "delivery";
  /** จากศูนย์แจ้งเตือน */
  flag: "" | "dup" | "noplan";
}

export const EMPTY_ACT_FILTERS: ActFilters = {
  search: "",
  preset: "",
  from: "",
  to: "",
  subPlot: "",
  stage: "",
  task: "",
  status: "",
  creator: "",
  responsible: "",
  contractor: "",
  source: "",
  flag: "",
};

export const DERIVED_LABEL: Record<DerivedStatus, string> = {
  done: "เสร็จสิ้น",
  active: "กำลังดำเนินการ",
  planned: "ยังไม่เริ่ม",
  overdue: "ล่าช้า",
  hold: "ระงับชั่วคราว",
  cancelled: "ยกเลิก",
};

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** วันจันทร์ของสัปดาห์ (วันที่ไทยแบบ YYYY-MM-DD) */
export function weekStart(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // จันทร์ = 0
  return addDays(iso, -dow);
}

export function presetRange(preset: DatePreset, today: string): { from: string; to: string } {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "week": {
      const s = weekStart(today);
      return { from: s, to: addDays(s, 6) };
    }
    case "month":
      return { from: `${today.slice(0, 7)}-01`, to: monthEnd(today) };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    default:
      return { from: "", to: "" };
  }
}

export function monthEnd(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function inRange(date: string | null, from: string, to: string): boolean {
  if (!from && !to) return true;
  if (!date) return false;
  return (!from || date >= from) && (!to || date <= to);
}

/** วันที่ของรายการ: วันทำจริง ถ้าไม่มีใช้วันแผน */
export const entryDate = (e: ActivityEntry) => e.actualDate ?? e.planDate;

/** วันครบกำหนด: วันสิ้นสุดตามแผน (step 29b) ถ้าไม่มีใช้วันที่ตามแผนเดิม */
export const dueDateOf = (e: ActivityEntry) => e.details?.planEndDate ?? e.planDate;

export function derivedStatus(e: ActivityEntry, today: string): DerivedStatus {
  if (e.details?.statusHold === "ยกเลิก") return "cancelled";
  if (e.details?.statusHold === "ระงับชั่วคราว") return "hold";
  if (e.status === "เสร็จสิ้น") return "done";
  if (e.status === "ล่าช้า") return "overdue";
  const due = dueDateOf(e);
  if (due && due < today) return "overdue";
  if (!e.actualDate && e.planDate && e.planDate >= today) return "planned";
  return "active";
}

/** จำนวนวันล่าช้า — เฉพาะเมื่อมีวันครบกำหนด (ไม่มีวัน = ไม่ตีความว่าล่าช้า) */
export function daysLate(e: ActivityEntry, today: string): number | null {
  const due = dueDateOf(e);
  if (!due || e.status === "เสร็จสิ้น" || e.details?.statusHold) return null;
  const d = daysBetween(due, today);
  return d > 0 ? d : null;
}

/** มีแผน = มีวันแผนหรือไร่ตามแผน */
export const hasPlan = (e: ActivityEntry) => Boolean(e.planDate) || e.plots.some((p) => (p.planRai ?? 0) > 0 || p.planPercent > 0);

/** ไร่ตามแผนของแปลงหนึ่ง (ใช้ plan_rai ก่อน ไม่มีใช้ % × พื้นที่) */
export const planRaiOf = (p: ActivityEntry["plots"][number]) => p.planRai ?? (p.areaRai * p.planPercent) / 100;
export const actualRaiOf = (p: ActivityEntry["plots"][number]) => p.actualRai ?? (p.areaRai * p.actualPercent) / 100;

export function applyFilters(entries: ActivityEntry[], f: ActFilters, today: string, duplicates: Set<string>): ActivityEntry[] {
  const q = f.search.trim().toLowerCase();
  return entries.filter((e) => {
    if (f.flag === "dup" && !duplicates.has(e.key)) return false;
    if (f.flag === "noplan" && (hasPlan(e) || e.deliveryId)) return false;
    if (f.status === "next") {
      if (!e.planDate || e.planDate < today || e.status === "เสร็จสิ้น" || e.details?.statusHold) return false;
    } else if (f.status.startsWith("db:")) {
      if (e.status !== f.status.slice(3)) return false;
    } else if (f.status && derivedStatus(e, today) !== f.status) return false;
    if (!inRange(entryDate(e), f.from, f.to)) return false;
    if (f.subPlot && !e.plots.some((p) => p.subPlotId === f.subPlot)) return false;
    if (f.stage !== "" && e.stageIndex !== Number(f.stage)) return false;
    if (f.task && e.taskName.trim() !== f.task) return false;
    if (f.creator && (e.creatorName ?? "") !== f.creator) return false;
    if (f.responsible && (e.details?.responsibleName ?? "") !== f.responsible) return false;
    if (f.contractor && (e.details?.contractor ?? "") !== f.contractor) return false;
    if (f.source === "delivery" && !e.deliveryId) return false;
    if (f.source === "manual" && e.deliveryId) return false;
    if (
      q &&
      !e.taskName.toLowerCase().includes(q) &&
      !e.plots.some((p) => p.subPlotName.toLowerCase().includes(q)) &&
      !(e.creatorName ?? "").toLowerCase().includes(q) &&
      !(e.details?.responsibleName ?? "").toLowerCase().includes(q) &&
      !(e.details?.contractor ?? "").toLowerCase().includes(q)
    )
      return false;
    return true;
  });
}

// ---------------------------------------------------------------- ตัวช่วย

const sum = <T,>(list: T[], pick: (x: T) => number) => list.reduce((s, x) => s + pick(x), 0);
/** หารอย่างปลอดภัย: ตัวหาร 0 หรือไม่มีข้อมูล → null */
export const ratio = (a: number, b: number): number | null => (b > 0 && Number.isFinite(a) ? a / b : null);

/** พื้นที่ไม่ซ้ำ: ไร่สะสมของแต่ละแปลงไม่เกินพื้นที่แปลง แล้วรวมกัน */
export function uniqueArea(rows: { subPlotId: string; rai: number }[], areaOf: Map<string, number>): number {
  const byPlot = new Map<string, number>();
  for (const r of rows) byPlot.set(r.subPlotId, (byPlot.get(r.subPlotId) ?? 0) + r.rai);
  let total = 0;
  for (const [id, rai] of byPlot) {
    const area = areaOf.get(id) ?? 0;
    total += area > 0 ? Math.min(rai, area) : rai;
  }
  return total;
}

/** ส่วนแบ่งค่าใช้จ่ายรายแปลง (แบ่งหลายแปลงตาม plot_split เดิม) — null = ส่วนกลาง */
export function expenseShares(x: ActivityExpense): { subPlotId: string | null; amount: number }[] {
  if (x.split?.length) return x.split.map((p) => ({ subPlotId: p.subPlotId, amount: x.amount * p.share }));
  return [{ subPlotId: x.subPlotId, amount: x.amount }];
}

/** Step 69: ค่าใช้จ่ายต่อขั้นตอน (ไม่รวมค่าหญ้าอัตโนมัติจากการขาย) */
export function costByStage(expenses: ActivityExpense[], from: string, to: string, subPlot: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const x of expenses) {
    if (x.deliveryId || !x.stageName || !inRange(x.date, from, to)) continue;
    for (const s of expenseShares(x)) if (!subPlot || s.subPlotId === subPlot) out.set(x.stageName, (out.get(x.stageName) ?? 0) + s.amount);
  }
  return out;
}

// ---------------------------------------------------------------- KPI ภาพรวม

export interface OverviewStats {
  total: number;
  done: number;
  active: number;
  planned: number;
  overdue: number;
  /** กิจกรรมเสร็จ ÷ กิจกรรมที่มีแผน */
  completionRate: number | null;
  applicable: number;
  planRai: number;
  actualRai: number;
  /** ไร่ทำจริง ÷ ไร่ตามแผน (เฉพาะแปลงที่มีแผน) */
  areaAchievement: number | null;
  remainingRai: number;
  /** ตันจากกิจกรรมเก็บเกี่ยว (รวมที่สร้างอัตโนมัติจากใบส่งมอบ) */
  harvestTons: number | null;
  /** ตันที่ส่งลูกค้า (จากใบส่งมอบ) */
  deliveredTons: number | null;
  dnCount: number;
  /** ไร่ที่ตัดสะสม / ไม่ซ้ำ (จากใบส่งมอบที่ใส่ไร่) */
  harvestRaiCumulative: number;
  harvestRaiUnique: number;
  /** ตัน/ไร่ ต่อรอบตัด — เฉพาะแถวที่มีทั้งตันและไร่ */
  yieldPerRound: number | null;
  tonsWithoutRai: number;
  rowsWithoutRai: number;
  waterRaiUnique: number;
  waterRaiCumulative: number;
  waterPlanRai: number;
  waterPlots: number;
  totalArea: number;
  activeArea: number;
  activityCost: number | null;
  grassCost: number;
  costPerRaiTotal: number | null;
  costPerTon: number | null;
  /** Step 29b — ทรัพยากรจริง (นับต่อกิจกรรม ไม่คูณจำนวนแปลง) */
  res: ResourceStats;
}

export interface ResourceStats {
  /** ไร่ทำจริงของกิจกรรมที่ใส่จำนวนแรงงาน ÷ คน-วัน (1 กิจกรรม = 1 วันงาน) */
  raiPerManDay: number | null;
  raiPerManHour: number | null;
  raiPerMachineHour: number | null;
  /** ตันเก็บเกี่ยว ÷ ชั่วโมงเครื่อง ของกิจกรรมเก็บเกี่ยวที่ใส่ชั่วโมง */
  tonPerHour: number | null;
  manDays: number;
  manHours: number;
  machineHours: number;
  fuelLiters: number;
  waterM3: number | null;
  pumpHours: number | null;
  waterPerRai: number | null;
  fertilizerKg: number | null;
  recorded: number;
}

export function resourceStats(entries: ActivityEntry[]): ResourceStats {
  const withDetail = entries.filter((e) => e.details);
  const pick = (f: (e: ActivityEntry) => number | null | undefined) => withDetail.filter((e) => (f(e) ?? 0) > 0);
  const lab = pick((e) => e.details?.laborCount);
  const labH = pick((e) => e.details?.laborHours);
  const mach = pick((e) => e.details?.machineHours);
  const rai = (list: ActivityEntry[]) => sum(list, (e) => sum(e.plots, actualRaiOf));
  const harvestMach = mach.filter((e) => e.stageIndex === 3 && e.totalTons !== null);
  const water = pick((e) => e.details?.waterM3);
  const pump = pick((e) => e.details?.pumpHours);
  const fert = pick((e) => e.details?.fertilizerKg);
  const manDays = sum(lab, (e) => e.details?.laborCount ?? 0);
  const manHours = sum(labH, (e) => e.details?.laborHours ?? 0);
  const machineHours = sum(mach, (e) => e.details?.machineHours ?? 0);
  const m3 = sum(water, (e) => e.details?.waterM3 ?? 0);
  return {
    raiPerManDay: ratio(rai(lab), manDays),
    raiPerManHour: ratio(rai(labH), manHours),
    raiPerMachineHour: ratio(rai(mach.filter((e) => e.stageIndex !== 3)), sum(mach.filter((e) => e.stageIndex !== 3), (e) => e.details?.machineHours ?? 0)),
    tonPerHour: ratio(
      sum(harvestMach, (e) => e.totalTons ?? 0),
      sum(harvestMach, (e) => e.details?.machineHours ?? 0),
    ),
    manDays,
    manHours,
    machineHours,
    fuelLiters: sum(withDetail, (e) => e.details?.fuelLiters ?? 0),
    waterM3: water.length ? m3 : null,
    pumpHours: pump.length ? sum(pump, (e) => e.details?.pumpHours ?? 0) : null,
    waterPerRai: ratio(m3, rai(water)),
    fertilizerKg: fert.length ? sum(fert, (e) => e.details?.fertilizerKg ?? 0) : null,
    recorded: withDetail.length,
  };
}

/** Step 29b: ค่าใช้จ่ายที่ผูกกับกิจกรรม (บิลเต็มใบ · 1 บิลผูกได้ 1 กิจกรรม) */
export function linkedCostByEntry(data: ActivitiesData): Map<string, number> {
  const amount = new Map(data.expenses.map((x) => [x.id, x.amount] as const));
  const out = new Map<string, number>();
  for (const [expId, key] of Object.entries(data.expenseLinks)) {
    const a = amount.get(expId);
    if (a !== undefined) out.set(key, (out.get(key) ?? 0) + a);
  }
  return out;
}

export function computeOverview(params: {
  data: ActivitiesData;
  entries: ActivityEntry[];
  from: string;
  to: string;
  subPlot: string;
  areaOf: Map<string, number>;
}): OverviewStats {
  const { data, entries, from, to, subPlot, areaOf } = params;
  const today = data.today;
  const st = entries.map((e) => derivedStatus(e, today));
  const applicable = entries.filter((e) => hasPlan(e) && !e.deliveryId && e.details?.statusHold !== "ยกเลิก");
  const plots = entries.flatMap((e) => e.plots);
  const planRai = sum(
    plots.filter((p) => planRaiOf(p) > 0),
    planRaiOf,
  );
  const actualOnPlanned = sum(
    plots.filter((p) => planRaiOf(p) > 0),
    actualRaiOf,
  );
  const actualRai = sum(plots, actualRaiOf);
  const harvestEntries = entries.filter((e) => e.stageIndex === 3 && e.totalTons !== null);
  const cut = data.cutLog.filter((r) => inRange(r.date, from, to) && (!subPlot || r.subPlotId === subPlot));
  const cutWithRai = cut.filter((r) => (r.rai ?? 0) > 0);
  const water = entries.filter((e) => isWateringTask(e.taskName)).flatMap((e) => e.plots);
  const scopePlots = data.groups.flatMap((g) => g.subPlots).filter((s) => !subPlot || s.id === subPlot);
  const exp = data.expensesReady
    ? data.expenses.filter((x) => inRange(x.date, from, to)).flatMap((x) => expenseShares(x).map((s) => ({ ...s, grass: Boolean(x.deliveryId) })))
    : [];
  const expScoped = exp.filter((s) => !subPlot || s.subPlotId === subPlot);
  const activityCost = data.expensesReady ? sum(expScoped.filter((s) => !s.grass), (s) => s.amount) : null;
  const deliveredTons = cut.length ? sum(cut, (r) => r.tons) : null;
  const totalArea = sum(scopePlots, (s) => s.areaRai);

  return {
    total: entries.length,
    done: st.filter((s) => s === "done").length,
    active: st.filter((s) => s === "active").length,
    planned: st.filter((s) => s === "planned").length,
    overdue: st.filter((s) => s === "overdue").length,
    applicable: applicable.length,
    completionRate: applicable.length ? (applicable.filter((e) => e.status === "เสร็จสิ้น").length / applicable.length) * 100 : null,
    planRai,
    actualRai,
    areaAchievement: ratio(actualOnPlanned * 100, planRai),
    remainingRai: Math.max(planRai - actualOnPlanned, 0),
    harvestTons: harvestEntries.length ? sum(harvestEntries, (e) => e.totalTons ?? 0) : null,
    deliveredTons,
    dnCount: new Set(cut.map((r) => r.deliveryId)).size,
    harvestRaiCumulative: sum(cutWithRai, (r) => r.rai ?? 0),
    harvestRaiUnique: uniqueArea(
      cutWithRai.map((r) => ({ subPlotId: r.subPlotId, rai: r.rai ?? 0 })),
      areaOf,
    ),
    yieldPerRound: ratio(
      sum(cutWithRai, (r) => r.tons),
      sum(cutWithRai, (r) => r.rai ?? 0),
    ),
    tonsWithoutRai: sum(
      cut.filter((r) => !((r.rai ?? 0) > 0)),
      (r) => r.tons,
    ),
    rowsWithoutRai: cut.filter((r) => !((r.rai ?? 0) > 0)).length,
    waterRaiUnique: uniqueArea(
      water.map((p) => ({ subPlotId: p.subPlotId, rai: actualRaiOf(p) })),
      areaOf,
    ),
    waterRaiCumulative: sum(water, actualRaiOf),
    waterPlanRai: sum(water, planRaiOf),
    waterPlots: new Set(water.map((p) => p.subPlotId)).size,
    totalArea,
    activeArea: sum(
      scopePlots.filter((s) => s.plantingDate || s.activityCount > 0),
      (s) => s.areaRai,
    ),
    activityCost,
    grassCost: sum(
      expScoped.filter((s) => s.grass),
      (s) => s.amount,
    ),
    costPerRaiTotal: activityCost === null ? null : ratio(activityCost, totalArea),
    costPerTon: activityCost === null || deliveredTons === null ? null : ratio(activityCost, deliveredTons),
    res: resourceStats(entries),
  };
}

// ---------------------------------------------------------------- ขั้นตอนงาน (Pipeline)

export interface PipelineStage {
  index: number;
  name: string;
  count: number;
  done: number;
  active: number;
  overdue: number;
  planned: number;
  /** % พื้นที่ที่ทำแล้วของขั้นนี้ (สะสม ถ่วงตามไร่ จาก v_stage_progress) */
  areaPercent: number | null;
  planPercent: number | null;
  /** แปลงที่มีงานขั้นนี้ */
  plots: number;
}

export function computePipeline(data: ActivitiesData, entries: ActivityEntry[], subPlot: string): PipelineStage[] {
  const scopePlots = data.groups.flatMap((g) => g.subPlots).filter((s) => !subPlot || s.id === subPlot);
  const area = sum(scopePlots, (s) => s.areaRai);
  return STAGES.map((name, index) => {
    const list = entries.filter((e) => e.stageIndex === index);
    const st = list.map((e) => derivedStatus(e, data.today));
    const weighted = (pick: (s: (typeof scopePlots)[number]) => number) =>
      area > 0 ? sum(scopePlots, (s) => Math.min(100, pick(s)) * s.areaRai) / area : null;
    return {
      index,
      name,
      count: list.length,
      done: st.filter((s) => s === "done").length,
      active: st.filter((s) => s === "active").length,
      overdue: st.filter((s) => s === "overdue").length,
      planned: st.filter((s) => s === "planned").length,
      // งานซ่อมไม่วัดเป็น % พื้นที่
      areaPercent: index === REPAIR_STAGE ? null : weighted((s) => s.stages[index]?.actual ?? 0),
      planPercent: index === REPAIR_STAGE ? null : weighted((s) => s.stages[index]?.plan ?? 0),
      plots: new Set(list.flatMap((e) => e.plots.map((p) => p.subPlotId))).size,
    };
  });
}

// ---------------------------------------------------------------- แผน vs จริง (กราฟ)

export interface PeriodPoint {
  key: string;
  label: string;
  planRai: number;
  actualRai: number;
  planCount: number;
  doneCount: number;
}

const thMonth = new Intl.DateTimeFormat("th-TH", { month: "short", year: "2-digit", timeZone: "UTC" });
const thDay = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });

/** แผน (ตามวันแผน) เทียบ จริง (ตามวันทำจริง) — รายสัปดาห์หรือรายเดือน หน่วยไร่และจำนวนงานแยกกัน */
export function planVsActualSeries(entries: ActivityEntry[], mode: "week" | "month", today: string, from: string, to: string): PeriodPoint[] {
  const keyOf = (d: string) => (mode === "week" ? weekStart(d) : `${d.slice(0, 7)}-01`);
  const buckets = new Map<string, PeriodPoint>();
  const get = (k: string) => {
    let b = buckets.get(k);
    if (!b) {
      const dt = new Date(`${k}T00:00:00Z`);
      b = { key: k, label: mode === "week" ? thDay.format(dt) : thMonth.format(dt), planRai: 0, actualRai: 0, planCount: 0, doneCount: 0 };
      buckets.set(k, b);
    }
    return b;
  };
  // ช่วงที่แสดง: ตามตัวกรอง ถ้าไม่ได้กรอง ย้อนหลัง 12 สัปดาห์ / 12 เดือน ถึงล่วงหน้า 2 สัปดาห์ / 1 เดือน
  const end = to || (mode === "week" ? addDays(today, 14) : monthEnd(addDays(`${today.slice(0, 7)}-01`, 32)));
  const start = from || (mode === "week" ? addDays(weekStart(today), -7 * 11) : `${addDays(`${today.slice(0, 7)}-01`, -330).slice(0, 7)}-01`);
  for (let k = keyOf(start); k <= end; k = mode === "week" ? addDays(k, 7) : `${addDays(monthEnd(k), 1)}`) get(k);
  for (const e of entries) {
    if (e.deliveryId) continue; // เก็บเกี่ยวอัตโนมัติไม่มีแผน — ไม่นับในกราฟแผน/จริง
    if (e.planDate && e.planDate >= start && e.planDate <= end) {
      const b = get(keyOf(e.planDate));
      b.planCount += 1;
      b.planRai += sum(e.plots, planRaiOf);
    }
    if (e.actualDate && e.actualDate >= start && e.actualDate <= end) {
      const b = get(keyOf(e.actualDate));
      b.actualRai += sum(e.plots, actualRaiOf);
      if (e.status === "เสร็จสิ้น") b.doneCount += 1;
    }
  }
  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export interface PlotPerf {
  subPlotId: string;
  name: string;
  planRai: number;
  actualRai: number;
  achievement: number | null;
}

export function perfBySubPlot(entries: ActivityEntry[]): PlotPerf[] {
  const map = new Map<string, PlotPerf>();
  for (const e of entries) {
    if (e.deliveryId) continue;
    for (const p of e.plots) {
      const r = map.get(p.subPlotId) ?? { subPlotId: p.subPlotId, name: p.subPlotName, planRai: 0, actualRai: 0, achievement: null };
      const plan = planRaiOf(p);
      r.planRai += plan;
      if (plan > 0) r.actualRai += actualRaiOf(p);
      map.set(p.subPlotId, r);
    }
  }
  return [...map.values()]
    .filter((r) => r.planRai > 0)
    .map((r) => ({ ...r, achievement: ratio(r.actualRai * 100, r.planRai) }))
    .sort((a, b) => b.planRai - a.planRai);
}

// ---------------------------------------------------------------- ศูนย์แจ้งเตือน

export type Severity = "critical" | "warning" | "info";
export type AlertGroup = "schedule" | "operation" | "quality";

export interface ActAlert {
  id: string;
  group: AlertGroup;
  severity: Severity;
  title: string;
  detail: string;
  count: number;
  /** กดแล้วไปที่ใด */
  action:
    | { kind: "filter"; tab: "list"; patch: Partial<ActFilters> }
    | { kind: "tab"; tab: "water" | "harvest" | "plots" | "cost" }
    | { kind: "link"; href: string };
}

export function computeAlerts(params: {
  data: ActivitiesData;
  entries: ActivityEntry[];
  duplicates: Set<string>;
  subPlot: string;
  from: string;
  to: string;
}): ActAlert[] {
  const { data, entries, duplicates, subPlot, from, to } = params;
  const today = data.today;
  const out: ActAlert[] = [];
  const overdue = entries.filter((e) => derivedStatus(e, today) === "overdue");
  const cut = data.cutLog.filter((r) => inRange(r.date, from, to) && (!subPlot || r.subPlotId === subPlot));
  if (overdue.length) {
    const maxLate = Math.max(0, ...overdue.map((e) => daysLate(e, today) ?? 0));
    out.push({
      id: "overdue",
      group: "schedule",
      severity: "critical",
      title: "งานล่าช้า",
      detail: maxLate > 0 ? `เลยวันแผนสูงสุด ${maxLate} วัน` : "บันทึกสถานะว่าล่าช้า",
      count: overdue.length,
      action: { kind: "filter", tab: "list", patch: { status: "overdue" } },
    });
  }
  const dueToday = entries.filter((e) => dueDateOf(e) === today && e.status !== "เสร็จสิ้น" && !e.details?.statusHold);
  if (dueToday.length)
    out.push({
      id: "today",
      group: "schedule",
      severity: "warning",
      title: "งานที่ครบกำหนดวันนี้",
      detail: "ตามวันแผนของกิจกรรม",
      count: dueToday.length,
      action: { kind: "filter", tab: "list", patch: { preset: "today", from: today, to: today, status: "" } },
    });
  const soon = entries.filter((e) => {
    const due = dueDateOf(e);
    return due && due > today && due <= addDays(today, 7) && e.status !== "เสร็จสิ้น" && !e.details?.statusHold;
  });
  if (soon.length)
    out.push({
      id: "soon",
      group: "schedule",
      severity: "info",
      title: "งานที่กำลังจะครบกำหนด (7 วัน)",
      detail: "ยังไม่เสร็จ",
      count: soon.length,
      action: { kind: "filter", tab: "list", patch: { status: "next" } },
    });
  const cal = data.calendarTasks.filter((t) => !subPlot || t.subPlotId === subPlot);
  const calLate = cal.filter((t) => t.status === "overdue");
  if (calLate.length)
    out.push({
      id: "cal-late",
      group: "schedule",
      severity: "warning",
      title: "งานในปฏิทินงานแปลงเลยกำหนด",
      detail: "ยังไม่ได้ติ๊กทำในหน้าปฏิทินงานแปลง",
      count: calLate.length,
      action: { kind: "link", href: "/tasks" },
    });
  const behind = entries.filter((e) => !e.deliveryId && e.status === "เสร็จสิ้น" && e.plots.some((p) => planRaiOf(p) > 0 && actualRaiOf(p) < planRaiOf(p) * 0.999));
  if (behind.length)
    out.push({
      id: "behind",
      group: "operation",
      severity: "warning",
      title: "ปิดงานแล้วแต่พื้นที่ต่ำกว่าแผน",
      detail: "สถานะเสร็จสิ้น แต่ไร่ทำจริงน้อยกว่าไร่ตามแผน",
      count: behind.length,
      action: { kind: "filter", tab: "list", patch: { status: "done" } },
    });
  // ข้อมูลไม่ครบ / คุณภาพข้อมูล
  const noRai = cut.filter((r) => !((r.rai ?? 0) > 0));
  if (noRai.length)
    out.push({
      id: "no-rai",
      group: "quality",
      severity: "warning",
      title: "มีผลผลิตแต่ไม่มีพื้นที่ตัด",
      detail: `${noRai.length} แถวในใบส่งมอบไม่ได้ใส่ "ไร่ที่ตัด" → คิด Yield ไม่ได้ (แสดง N/A)`,
      count: noRai.length,
      action: { kind: "tab", tab: "harvest" },
    });
  if (duplicates.size)
    out.push({
      id: "dup",
      group: "quality",
      severity: "warning",
      title: "อาจบันทึกซ้ำ",
      detail: "แปลง วันที่ ขั้นตอน และชื่องานเดียวกัน หรือเก็บเกี่ยวซ้ำกับใบส่งมอบ",
      count: duplicates.size,
      action: { kind: "filter", tab: "list", patch: { flag: "dup" } },
    });
  const noPlan = entries.filter((e) => !e.deliveryId && !hasPlan(e));
  if (noPlan.length)
    out.push({
      id: "noplan",
      group: "quality",
      severity: "info",
      title: "ไม่มีเป้าหมาย/แผน",
      detail: "ไม่มีวันแผนและไร่ตามแผน จึงวัดความสำเร็จเทียบแผนไม่ได้",
      count: noPlan.length,
      action: { kind: "filter", tab: "list", patch: { flag: "noplan" } },
    });
  const plots = data.groups.flatMap((g) => g.subPlots).filter((s) => !subPlot || s.id === subPlot);
  const noArea = plots.filter((s) => !(s.areaRai > 0));
  if (noArea.length)
    out.push({
      id: "no-area",
      group: "quality",
      severity: "warning",
      title: "แปลงย่อยไม่มีข้อมูลพื้นที่",
      detail: noArea
        .slice(0, 4)
        .map((s) => s.name)
        .join(", ") + (noArea.length > 4 ? " …" : ""),
      count: noArea.length,
      action: { kind: "link", href: "/plants" },
    });
  const noPlanting = plots.filter((s) => !s.plantingDate);
  if (noPlanting.length)
    out.push({
      id: "no-planting",
      group: "quality",
      severity: "info",
      title: "แปลงย่อยยังไม่มีวันปลูก",
      detail: "ปฏิทินงานแปลงและอายุพืชจึงคำนวณไม่ได้",
      count: noPlanting.length,
      action: { kind: "link", href: "/tasks" },
    });
  // ---- Step 29b: แจ้งเตือนจากเป้าหมายที่ผู้บริหารตั้ง (ไม่มีเป้า = ไม่แจ้ง)
  const targetOf = new Map(data.targets.map((t) => [t.plantId, t] as const));
  const plotPlant = new Map(data.groups.flatMap((g) => g.subPlots.map((sp) => [sp.id, g.id] as const)));
  // ให้น้ำเกินกำหนด: วันให้น้ำล่าสุด + รอบ (วัน) < วันนี้
  const lastWater = new Map<string, string>();
  for (const e of data.entries) {
    if (!/ให้น้ำ|รดน้ำ|สูบน้ำ/.test(e.taskName) || !e.actualDate) continue;
    for (const p of e.plots) if ((lastWater.get(p.subPlotId) ?? "") < e.actualDate) lastWater.set(p.subPlotId, e.actualDate);
  }
  const waterLate = plots.filter((sp) => {
    const t = targetOf.get(plotPlant.get(sp.id) ?? "");
    const last = lastWater.get(sp.id);
    return t?.irrigationEveryDays && last && addDays(last, t.irrigationEveryDays) < today;
  });
  if (waterLate.length)
    out.push({
      id: "water-late",
      group: "operation",
      severity: "warning",
      title: "เกินกำหนดให้น้ำ",
      detail: `ให้น้ำครั้งล่าสุดนานกว่ารอบที่ตั้งไว้: ${waterLate.slice(0, 4).map((s) => s.name).join(", ")}${waterLate.length > 4 ? " …" : ""}`,
      count: waterLate.length,
      action: { kind: "tab", tab: "water" },
    });
  const waterOdd = entries.filter((e) => {
    const t = targetOf.get(e.plantId);
    const m3 = e.details?.waterM3;
    const rai = sum(e.plots, actualRaiOf);
    if (!t?.waterM3PerRai || !m3 || !(rai > 0)) return false;
    const tol = (t.waterTolerancePct ?? 0) / 100;
    const per = m3 / rai;
    return per > t.waterM3PerRai * (1 + tol) || per < t.waterM3PerRai * (1 - tol);
  });
  if (waterOdd.length)
    out.push({
      id: "water-odd",
      group: "operation",
      severity: "warning",
      title: "ปริมาณน้ำผิดปกติ",
      detail: "ลบ.ม./ไร่ ต่างจากค่ามาตรฐานเกินค่าเผื่อที่ตั้งไว้",
      count: waterOdd.length,
      action: { kind: "tab", tab: "water" },
    });
  const lowYield = [...new Set(cut.filter((r) => (r.rai ?? 0) > 0).map((r) => r.plantId))].filter((pid) => {
    const t = targetOf.get(pid)?.targetYieldTonRai;
    const rows = cut.filter((r) => r.plantId === pid && (r.rai ?? 0) > 0);
    const y = ratio(
      sum(rows, (r) => r.tons),
      sum(rows, (r) => r.rai ?? 0),
    );
    return t && y !== null && y < t;
  });
  if (lowYield.length)
    out.push({
      id: "low-yield",
      group: "operation",
      severity: "warning",
      title: "ผลผลิตต่ำกว่าเป้าหมาย",
      detail: "Yield ตัน/ไร่ ต่อรอบตัด ต่ำกว่าค่าเป้าหมายของ Plant",
      count: lowYield.length,
      action: { kind: "tab", tab: "harvest" },
    });
  if (data.expensesReady) {
    const highCost = data.groups.filter((g) => {
      const t = targetOf.get(g.id);
      if (!t?.targetCostPerRai && !t?.targetCostPerTon) return false;
      const cost = sum(
        data.expenses.filter((x) => x.plantId === g.id && !x.deliveryId && inRange(x.date, from, to)),
        (x) => x.amount,
      );
      const area = sum(g.subPlots, (sp) => sp.areaRai);
      const tons = sum(
        cut.filter((r) => r.plantId === g.id),
        (r) => r.tons,
      );
      const perRai = ratio(cost, area);
      const perTon = ratio(cost, tons);
      return (t.targetCostPerRai && perRai !== null && perRai > t.targetCostPerRai) || (t.targetCostPerTon && perTon !== null && perTon > t.targetCostPerTon);
    });
    if (highCost.length)
      out.push({
        id: "high-cost",
        group: "operation",
        severity: "critical",
        title: "ต้นทุนสูงกว่าเป้าหมาย",
        detail: `${highCost.map((g) => g.name).join(", ")} · ต้นทุนต่อไร่หรือต่อตันในช่วงนี้เกินเป้า`,
        count: highCost.length,
        action: { kind: "tab", tab: "cost" },
      });
  }
  const noResp = entries.filter((e) => !e.deliveryId && e.details !== null && !e.details.responsibleName && derivedStatus(e, today) !== "done");
  if (data.form.detailsReady && noResp.length)
    out.push({
      id: "no-resp",
      group: "quality",
      severity: "info",
      title: "ไม่มีผู้รับผิดชอบ",
      detail: "งานที่ยังไม่เสร็จและยังไม่ได้ระบุผู้รับผิดชอบ",
      count: noResp.length,
      action: { kind: "filter", tab: "list", patch: { status: "active" } },
    });

  if (!data.expensesReady)
    out.push({
      id: "no-cost",
      group: "quality",
      severity: "info",
      title: "อ่านข้อมูลค่าใช้จ่ายไม่ได้",
      detail: "ต้นทุนกิจกรรมจึงแสดง N/A",
      count: 1,
      action: { kind: "tab", tab: "cost" },
    });
  const order: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

// ---------------------------------------------------------------- ผลิตภาพตามชนิดงาน

export interface TaskProductivity {
  task: string;
  stageName: string;
  count: number;
  actualRai: number;
  planRai: number;
  achievement: number | null;
  workDays: number;
  raiPerDay: number | null;
  tons: number | null;
  /** Step 29b: จากช่องแรงงาน/ชั่วโมงเครื่อง (N/A เมื่อยังไม่มีข้อมูล) */
  raiPerManDay: number | null;
  raiPerMachineHour: number | null;
}

/** ไร่ต่อวันทำงาน = ไร่ทำจริง ÷ จำนวนวันที่มีการทำงานจริง (ไม่ใช่วันแรงงาน: ยังไม่มีข้อมูลคน/ชั่วโมง) */
export function productivityByTask(entries: ActivityEntry[]): TaskProductivity[] {
  const map = new Map<string, { e: ActivityEntry[] }>();
  for (const e of entries) {
    const k = e.taskName.trim() || "(ไม่ระบุชื่องาน)";
    map.set(k, { e: [...(map.get(k)?.e ?? []), e] });
  }
  return [...map.entries()]
    .map(([task, { e }]) => {
      const plots = e.flatMap((x) => x.plots);
      const actualRai = sum(plots, actualRaiOf);
      const planned = plots.filter((p) => planRaiOf(p) > 0);
      const planRai = sum(planned, planRaiOf);
      const workDays = new Set(e.map((x) => x.actualDate).filter(Boolean)).size;
      const withTons = e.filter((x) => x.totalTons !== null);
      return {
        task,
        stageName: e[0].stageName,
        count: e.length,
        actualRai,
        planRai,
        achievement: ratio(sum(planned, actualRaiOf) * 100, planRai),
        workDays,
        raiPerDay: ratio(actualRai, workDays),
        tons: withTons.length ? sum(withTons, (x) => x.totalTons ?? 0) : null,
        raiPerManDay: resourceStats(e).raiPerManDay,
        raiPerMachineHour: resourceStats(e).raiPerMachineHour,
      };
    })
    .sort((a, b) => b.count - a.count);
}

export interface ContractorRow {
  name: string;
  count: number;
  actualRai: number;
  cost: number | null;
  costPerRai: number | null;
  raiPerManDay: number | null;
}

/** Step 29b: ผลงานตามผู้รับเหมา/ทีม (เฉพาะกิจกรรมที่บันทึกเอง) · ต้นทุน = บิลที่ผูกกับกิจกรรม */
export function contractorStats(entries: ActivityEntry[], linked: Map<string, number> | null): ContractorRow[] {
  const m = new Map<string, ActivityEntry[]>();
  for (const e of entries) {
    const k = e.details?.contractor?.trim();
    if (!k || e.deliveryId) continue;
    m.set(k, [...(m.get(k) ?? []), e]);
  }
  return [...m.entries()]
    .map(([name, list]) => {
      const actualRai = sum(list.flatMap((x) => x.plots), actualRaiOf);
      const cost = linked ? sum(list, (x) => linked.get(x.key) ?? 0) : null;
      return { name, count: list.length, actualRai, cost, costPerRai: cost ? ratio(cost, actualRai) : null, raiPerManDay: resourceStats(list).raiPerManDay };
    })
    .sort((a, b) => b.actualRai - a.actualRai);
}

export type { CutLogRow };

// ---------------------------------------------------------------- รอบการผลิต (Crop Cycle)

/**
 * Step 29b: รอบของงาน = รอบหลังการตัดครั้งล่าสุดก่อนวันทำงาน (จากใบส่งมอบ/เก็บเกี่ยว)
 * ไม่ต้องมีตารางใหม่: หญ้าตัดหลายรอบ งานบำรุงหลังตัดจึงแยกตามรอบได้
 */
export function cutDatesByPlot(data: ActivitiesData): Map<string, string[]> {
  const m = new Map<string, Set<string>>();
  const add = (id: string, d: string | null) => {
    if (!d) return;
    const set = m.get(id) ?? new Set<string>();
    set.add(d);
    m.set(id, set);
  };
  for (const r of data.cutLog) add(r.subPlotId, r.date);
  for (const e of data.entries) if (e.stageIndex === 3 && e.actualDate) for (const p of e.plots) add(p.subPlotId, e.actualDate);
  return new Map([...m.entries()].map(([k, v]) => [k, [...v].sort()]));
}

export function cycleLabel(cuts: Map<string, string[]>, subPlotId: string, date: string | null, plantingDate: string | null): { label: string; start: string | null } {
  if (!date) return { label: "–", start: null };
  const list = (cuts.get(subPlotId) ?? []).filter((d) => d < date && (!plantingDate || d > plantingDate));
  const last = list.at(-1) ?? null;
  if (last) return { label: `หลังตัด ${fmtShort(last)}`, start: last };
  if (plantingDate && plantingDate <= date) return { label: "รอบปลูก", start: plantingDate };
  return { label: "ก่อนตัดครั้งแรก", start: null };
}

const shortFmt = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtShort = (d: string) => shortFmt.format(new Date(`${d}T00:00:00Z`));

/** Step 29b: Yield ต่อปี (ย้อนหลัง 365 วันจากวันนี้) = ตันที่มีไร่ ÷ พื้นที่ไม่ซ้ำที่ตัด — ไม่ใช้ Yield ต่อรอบแทน */
export function yieldPerYear(data: ActivitiesData, areaOf: Map<string, number>, subPlot: string): { value: number | null; rounds: number } {
  const since = addDays(data.today, -365);
  const rows = data.cutLog.filter((r) => r.date > since && (r.rai ?? 0) > 0 && (!subPlot || r.subPlotId === subPlot));
  const unique = uniqueArea(
    rows.map((r) => ({ subPlotId: r.subPlotId, rai: r.rai ?? 0 })),
    areaOf,
  );
  const cum = sum(rows, (r) => r.rai ?? 0);
  return { value: ratio(sum(rows, (r) => r.tons), unique), rounds: unique > 0 ? cum / unique : 0 };
}
