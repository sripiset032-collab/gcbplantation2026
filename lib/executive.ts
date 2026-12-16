/**
 * Step 47 — Executive dashboard + Daily Executive Report (one data source for both).
 *
 * Money numbers are summed from the raw rows of the chosen period (deliveries by
 * delivery_date, expenses by expense_date), Asia/Bangkok dates. Activity progress
 * and plot area keep the existing cumulative logic (v_stage_progress via loadDashboard).
 * Nothing here changes or "fixes" source data: mismatches are only reported in `checks`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRODUCTS, STAGES } from "@/lib/constants";
import { loadDashboard } from "@/lib/dashboard";
import { parsePlotSplit } from "@/lib/expense-split";
import type { Plant } from "@/lib/types";

export type PeriodMode = "day" | "mtd" | "ytd" | "custom";

export interface Period {
  mode: PeriodMode;
  /** report date (YYYY-MM-DD, Bangkok) */
  date: string;
  from: string;
  to: string;
  /** e.g. "ประจำวันที่ 16 ธ.ค. 2569" */
  label: string;
  /** short mode label, e.g. "เดือนนี้ (MTD)" */
  modeLabel: string;
}

export interface Agg {
  revenue: number;
  tons: number;
  cost: number;
  plantationCost: number;
  centralCost: number;
  deliveries: number;
}

export interface KpiBlock {
  /** the selected period */
  main: Agg;
  /** month-to-date of the report date (shown beside daily numbers) */
  mtd: Agg;
  /** the period before, same length; null when no data existed then */
  prev: Agg | null;
  prevLabel: string | null;
}

export interface TargetBlock {
  /** label of the target period, e.g. "เดือนธันวาคม 2569" */
  label: string;
  hasTargets: boolean;
  revenueActual: number;
  revenueTarget: number;
  /** target pro-rated to the report date (days passed ÷ days in month) */
  revenuePlanToDate: number;
  tonsActual: number;
  tonsTarget: number;
  tonsPlanToDate: number;
}

export interface CategorySlice {
  category: string;
  amount: number;
  share: number;
  plantation: number;
  central: number;
}

export interface TrendMonth {
  key: string;
  label: string;
  /** null = no data recorded yet that month (N/A, drawn as a gap) */
  revenue: number | null;
  cost: number | null;
  profit: number | null;
  tons: number | null;
  partial: boolean;
}

export interface StageRow {
  index: number;
  name: string;
  totalRai: number;
  doneRai: number;
  planRai: number;
  donePercent: number;
  planPercent: number;
  remainingRai: number;
  /** done − plan (rai) */
  varianceRai: number;
  /** linked activity costs ÷ rai done; null = no linked costs */
  costPerRai: number | null;
  plotsDone: number;
  plotsStarted: number;
  plotCount: number;
}

export interface ProductRow {
  product: string;
  planTons: number;
  actualTons: number;
  planRevenue: number;
  actualRevenue: number;
  avgPrice: number | null;
  targetPrice: number | null;
}

export interface SiteRow {
  plantId: string;
  code: string;
  name: string;
  areaRai: number;
  subPlots: number;
  tons: number;
  revenue: number;
  cost: number;
  profit: number | null;
  costPerTon: number | null;
  /** period tons ÷ rai cut in the period (deliveries.cut_rai) */
  yieldPerRai: number | null;
  progress: number;
  stages: number[];
  photo: string;
  lastDeliveries: { date: string; tons: number; revenue: number }[];
}

export interface Check {
  label: string;
  ok: boolean;
  detail: string;
}

export interface ExecData {
  period: Period;
  plantName: string;
  plantCode: string | null;
  generatedAt: string;
  /** latest change seen in the data (delivery/expense created_at) */
  lastUpdated: string | null;
  showProfit: boolean;
  kpi: KpiBlock;
  target: TargetBlock;
  categories: CategorySlice[];
  trend: TrendMonth[];
  overallProgress: number;
  totalRai: number;
  plotCount: number;
  stages: StageRow[];
  products: ProductRow[];
  sites: SiteRow[];
  checks: Check[];
}

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PHOTOS = ["/dashboard/field-1.webp", "/dashboard/field-2.webp", "/dashboard/field-3.webp"];

const n = (v: unknown) => {
  const x = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

// ---------- dates ----------
const toUTC = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromUTC = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDaysIso = (d: string, days: number) => fromUTC(toUTC(d) + days * 86_400_000);
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12
const dayCount = (from: string, to: string) => Math.round((toUTC(to) - toUTC(from)) / 86_400_000) + 1;
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => `${d.slice(0, 7)}-${String(daysIn(+d.slice(0, 4), +d.slice(5, 7))).padStart(2, "0")}`;

export function thaiDate(d: string, short = false): string {
  const m = +d.slice(5, 7) - 1;
  return `${+d.slice(8, 10)} ${short ? MONTHS_SHORT[m] : MONTHS[m]} ${+d.slice(0, 4) + 543}`;
}
export const thaiMonth = (d: string) => `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(0, 4) + 543}`;

export function bangkokStamp(iso: string | Date): string {
  return new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) + " น.";
}

const MODE_LABEL: Record<PeriodMode, string> = {
  day: "รายวัน (Daily)",
  mtd: "เดือนนี้ถึงวันที่ (MTD)",
  ytd: "ปีนี้ถึงวันที่ (YTD)",
  custom: "กำหนดช่วงเอง",
};

/** Reads ?period=&date=&from=&to= (all optional). Default = MTD of today. */
export function resolvePeriod(
  params: { period?: string; date?: string; from?: string; to?: string },
  today: string,
): Period {
  const mode: PeriodMode = (["day", "mtd", "ytd", "custom"] as const).find((m) => m === params.period) ?? "mtd";
  let date = params.date && DATE_RE.test(params.date) ? params.date : today;
  if (date > today) date = today;
  let from = date;
  let to = date;
  if (mode === "mtd") from = monthStart(date);
  if (mode === "ytd") from = `${date.slice(0, 4)}-01-01`;
  if (mode === "custom") {
    from = params.from && DATE_RE.test(params.from) ? params.from : monthStart(date);
    to = params.to && DATE_RE.test(params.to) ? params.to : date;
    if (to > today) to = today;
    if (from > to) [from, to] = [to, from];
    if (dayCount(from, to) > 800) from = addDaysIso(to, -799);
    date = to;
  }
  const label =
    mode === "day"
      ? `ประจำวันที่ ${thaiDate(date)}`
      : mode === "mtd"
        ? `${thaiDate(from, true)} – ${thaiDate(to, true)}`
        : `${thaiDate(from, true)} – ${thaiDate(to, true)}`;
  return { mode, date, from, to, label, modeLabel: MODE_LABEL[mode] };
}

/** Query string for links that keep the same filters. */
export function periodQuery(p: Period, plantCode: string | null, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  if (plantCode) q.set("plant", plantCode);
  q.set("period", p.mode);
  q.set("date", p.date);
  if (p.mode === "custom") {
    q.set("from", p.from);
    q.set("to", p.to);
  }
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

function previousRange(p: Period): { from: string; to: string; label: string } {
  if (p.mode === "day") {
    const d = addDaysIso(p.date, -1);
    return { from: d, to: d, label: "เทียบเมื่อวาน" };
  }
  if (p.mode === "mtd") {
    const y = +p.date.slice(0, 4);
    const m = +p.date.slice(5, 7);
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const day = Math.min(+p.date.slice(8, 10), daysIn(py, pm));
    const base = `${py}-${String(pm).padStart(2, "0")}`;
    return { from: `${base}-01`, to: `${base}-${String(day).padStart(2, "0")}`, label: "เทียบช่วงเดียวกันเดือนก่อน" };
  }
  if (p.mode === "ytd") {
    const y = +p.date.slice(0, 4) - 1;
    const md = p.date.slice(5) === "02-29" ? "02-28" : p.date.slice(5);
    return { from: `${y}-01-01`, to: `${y}-${md}`, label: "เทียบช่วงเดียวกันปีก่อน" };
  }
  const len = dayCount(p.from, p.to);
  const to = addDaysIso(p.from, -1);
  return { from: addDaysIso(to, -(len - 1)), to, label: `เทียบ ${len} วันก่อนหน้า` };
}

// ---------- rows ----------
interface DRow {
  delivery_date: string;
  plant_id: string;
  product: string | null;
  net_weight_tons: number | string | null;
  total_amount: number | string | null;
  cut_rai?: number | string | null;
  created_at?: string | null;
}
interface ERow {
  expense_date: string;
  plant_id: string;
  sub_plot_id: string | null;
  plot_split: unknown;
  category: string | null;
  amount: number | string | null;
  created_at?: string | null;
}

const blank = (): Agg => ({ revenue: 0, tons: 0, cost: 0, plantationCost: 0, centralCost: 0, deliveries: 0 });
const isPlantation = (e: ERow) => !!e.sub_plot_id || parsePlotSplit(e.plot_split) !== null;

function aggregate(ds: DRow[], es: ERow[], from: string, to: string): Agg {
  const a = blank();
  for (const d of ds) {
    if (d.delivery_date < from || d.delivery_date > to) continue;
    a.revenue += n(d.total_amount);
    a.tons += n(d.net_weight_tons);
    a.deliveries += 1;
  }
  for (const e of es) {
    if (e.expense_date < from || e.expense_date > to) continue;
    const v = n(e.amount);
    a.cost += v;
    if (isPlantation(e)) a.plantationCost += v;
    else a.centralCost += v;
  }
  return a;
}

/** Fraction of [from,to] that falls inside the given month (by days) */
function monthOverlap(month: string, from: string, to: string): { touched: boolean; fraction: number } {
  const s = monthStart(month);
  const e = monthEnd(month);
  const a = s > from ? s : from;
  const b = e < to ? e : to;
  if (a > b) return { touched: false, fraction: 0 };
  return { touched: true, fraction: dayCount(a, b) / daysIn(+month.slice(0, 4), +month.slice(5, 7)) };
}

async function selectAll<T>(build: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  const size = 1000;
  for (let page = 0; page < 60; page++) {
    const { data, error } = await build(page * size, page * size + size - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

export async function loadExecutive(
  supabase: SupabaseClient,
  opts: { plants: Plant[]; selectedPlant: Plant | null; showProfit: boolean; period: Period; today: string },
): Promise<ExecData> {
  const { plants, selectedPlant, showProfit, period, today } = opts;
  const plantId = selectedPlant?.id ?? null;
  const prev = previousRange(period);

  // 6 months of trend ending at the report month
  const trendKeys: string[] = [];
  {
    let y = +period.to.slice(0, 4);
    let m = +period.to.slice(5, 7);
    for (let i = 0; i < 6; i++) {
      trendKeys.unshift(`${y}-${String(m).padStart(2, "0")}`);
      if (--m === 0) [m, y] = [12, y - 1];
    }
  }
  const loadFrom = [period.from, prev.from, monthStart(period.date), `${trendKeys[0]}-01`].sort()[0];
  const loadTo = period.to;

  const delivQuery = (cols: string) => (a: number, b: number) => {
    let q = supabase.from("deliveries").select(cols).gte("delivery_date", loadFrom).lte("delivery_date", loadTo);
    if (plantId) q = q.eq("plant_id", plantId);
    return q.order("delivery_date").order("id").range(a, b);
  };
  const expQuery = (a: number, b: number) => {
    let q = supabase
      .from("expenses")
      .select("expense_date, plant_id, sub_plot_id, plot_split, category, amount, created_at")
      .gte("expense_date", loadFrom)
      .lte("expense_date", loadTo);
    if (plantId) q = q.eq("plant_id", plantId);
    return q.order("expense_date").order("id").range(a, b);
  };
  let targetQ = supabase
    .from("sales_targets")
    .select("month, plant_id, product, target_tons, target_amount")
    .gte("month", `${loadFrom.slice(0, 7)}-01`)
    .lte("month", loadTo);
  let firstDQ = supabase.from("deliveries").select("delivery_date").order("delivery_date").limit(1);
  let firstEQ = supabase.from("expenses").select("expense_date").order("expense_date").limit(1);
  if (plantId) {
    targetQ = targetQ.eq("plant_id", plantId);
    firstDQ = firstDQ.eq("plant_id", plantId);
    firstEQ = firstEQ.eq("plant_id", plantId);
  }

  const [ds, es, targetsRes, firstD, firstE, dash, links] = await Promise.all([
    // cut_rai is from step 24; fall back without it
    selectAll<DRow>(delivQuery("delivery_date, plant_id, product, net_weight_tons, total_amount, cut_rai, created_at")).catch(() =>
      selectAll<DRow>(delivQuery("delivery_date, plant_id, product, net_weight_tons, total_amount, created_at")),
    ),
    selectAll<ERow>(expQuery),
    targetQ,
    firstDQ,
    firstEQ,
    loadDashboard({ plants, selectedPlant, showProfit }),
    loadStageCosts(supabase, plantId),
  ]);

  const firstData = [firstD.data?.[0]?.delivery_date, firstE.data?.[0]?.expense_date].filter(Boolean).sort()[0] as string | undefined;

  // ---- KPI ----
  const main = aggregate(ds, es, period.from, period.to);
  const mtd = aggregate(ds, es, monthStart(period.date), period.date);
  const hasPrevData = !!firstData && firstData <= prev.to;
  const kpi: KpiBlock = {
    main,
    mtd,
    prev: hasPrevData ? aggregate(ds, es, prev.from, prev.to) : null,
    prevLabel: hasPrevData ? prev.label : null,
  };

  // ---- targets (day mode → its month to date) ----
  const tFrom = period.mode === "day" ? monthStart(period.date) : period.from;
  const tTo = period.mode === "day" ? period.date : period.to;
  const targets = targetsRes.error ? [] : (targetsRes.data ?? []);
  let revenueTarget = 0, tonsTarget = 0, revenuePlan = 0, tonsPlan = 0;
  const productPlan = new Map<string, { tons: number; revenue: number }>();
  for (const t of targets) {
    const ov = monthOverlap(String(t.month), tFrom, tTo);
    if (!ov.touched) continue;
    revenueTarget += n(t.target_amount);
    tonsTarget += n(t.target_tons);
    revenuePlan += n(t.target_amount) * ov.fraction;
    tonsPlan += n(t.target_tons) * ov.fraction;
    const pp = productPlan.get(t.product) ?? { tons: 0, revenue: 0 };
    pp.tons += n(t.target_tons);
    pp.revenue += n(t.target_amount);
    productPlan.set(t.product, pp);
  }
  const tAgg = period.mode === "day" ? mtd : main;
  const singleMonth = tFrom.slice(0, 7) === tTo.slice(0, 7);
  const target: TargetBlock = {
    label: singleMonth ? `เดือน${thaiMonth(tFrom)}` : `${thaiDate(tFrom, true)} – ${thaiDate(tTo, true)}`,
    hasTargets: productPlan.size > 0,
    revenueActual: tAgg.revenue,
    revenueTarget,
    revenuePlanToDate: revenuePlan,
    tonsActual: tAgg.tons,
    tonsTarget,
    tonsPlanToDate: tonsPlan,
  };

  // ---- cost by category (selected period) ----
  const cat = new Map<string, CategorySlice>();
  for (const e of es) {
    if (e.expense_date < period.from || e.expense_date > period.to) continue;
    const key = e.category || "ไม่ระบุหมวด";
    const c = cat.get(key) ?? { category: key, amount: 0, share: 0, plantation: 0, central: 0 };
    const v = n(e.amount);
    c.amount += v;
    if (isPlantation(e)) c.plantation += v;
    else c.central += v;
    cat.set(key, c);
  }
  const categories = [...cat.values()].sort((a, b) => b.amount - a.amount);
  for (const c of categories) c.share = main.cost > 0 ? (c.amount / main.cost) * 100 : 0;

  // ---- trend ----
  const curMonth = today.slice(0, 7);
  const trend: TrendMonth[] = trendKeys.map((key) => {
    const na = !firstData || key < firstData.slice(0, 7) || key > curMonth;
    const end = key === period.to.slice(0, 7) ? period.to : monthEnd(`${key}-01`);
    const a = aggregate(ds, es, `${key}-01`, end);
    return {
      key,
      label: MONTHS_SHORT[+key.slice(5, 7) - 1],
      revenue: na ? null : a.revenue,
      cost: na ? null : a.cost,
      profit: na || !showProfit ? null : a.revenue - a.cost,
      tons: na ? null : a.tons,
      partial: end !== monthEnd(`${key}-01`),
    };
  });

  // ---- stages (cumulative, existing logic) ----
  const stages: StageRow[] = dash.stageOverview.map((s) => {
    const linked = links?.get(s.index) ?? null;
    return {
      index: s.index,
      name: s.name,
      totalRai: s.totalRai,
      doneRai: s.doneRai,
      planRai: s.planRai,
      donePercent: s.donePercent,
      planPercent: s.planPercent,
      remainingRai: Math.max(0, s.totalRai - s.doneRai),
      varianceRai: s.doneRai - s.planRai,
      costPerRai: linked ? ratio(linked, s.doneRai) : null,
      plotsDone: s.plotsDone,
      plotsStarted: s.plotsStarted,
      plotCount: s.plotCount,
    };
  });
  const overallProgress = stages.length ? stages.reduce((a, s) => a + s.donePercent, 0) / stages.length : 0;
  const totalRai = dash.stageOverview[0]?.totalRai ?? 0;
  const plotCount = dash.stageOverview[0]?.plotCount ?? 0;

  // ---- products (selected period; day → month to date like targets) ----
  const products: ProductRow[] = PRODUCTS.map((product) => {
    let tons = 0, revenue = 0;
    for (const d of ds) {
      if (d.delivery_date < tFrom || d.delivery_date > tTo) continue;
      if ((d.product || "หญ้าสดสับ") !== product) continue;
      tons += n(d.net_weight_tons);
      revenue += n(d.total_amount);
    }
    const plan = productPlan.get(product) ?? { tons: 0, revenue: 0 };
    return {
      product,
      planTons: plan.tons,
      actualTons: tons,
      planRevenue: plan.revenue,
      actualRevenue: revenue,
      avgPrice: ratio(revenue, tons),
      targetPrice: ratio(plan.revenue, plan.tons),
    };
  });

  // ---- sites ----
  const siteCards = selectedPlant ? dash.plants.filter((p) => p.plantId === selectedPlant.id) : dash.plants;
  const sites: SiteRow[] = siteCards.map((p, i) => {
    let tons = 0, revenue = 0, cost = 0, cutRai = 0;
    const recent: SiteRow["lastDeliveries"] = [];
    for (const d of ds) {
      if (d.plant_id !== p.plantId || d.delivery_date < period.from || d.delivery_date > period.to) continue;
      tons += n(d.net_weight_tons);
      revenue += n(d.total_amount);
      cutRai += n(d.cut_rai);
      const last = recent.find((r) => r.date === d.delivery_date);
      if (last) {
        last.tons += n(d.net_weight_tons);
        last.revenue += n(d.total_amount);
      } else recent.push({ date: d.delivery_date, tons: n(d.net_weight_tons), revenue: n(d.total_amount) });
    }
    for (const e of es) if (e.plant_id === p.plantId && e.expense_date >= period.from && e.expense_date <= period.to) cost += n(e.amount);
    const plant = plants.find((x) => x.id === p.plantId);
    return {
      plantId: p.plantId,
      code: p.code,
      name: plant?.source || p.name,
      areaRai: p.areaRai,
      subPlots: p.subPlotCount,
      tons,
      revenue,
      cost,
      profit: showProfit ? revenue - cost : null,
      costPerTon: showProfit ? ratio(cost, tons) : null,
      yieldPerRai: ratio(tons, cutRai),
      progress: p.overallPercent,
      stages: p.stages.map((s) => s.donePercent),
      photo: PHOTOS[i % PHOTOS.length],
      lastDeliveries: recent.reverse().slice(0, 5),
    };
  });

  // ---- validation (report only, never "fixes" data) ----
  const close = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const fmt = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 2 });
  const inPeriodD = ds.filter((d) => d.delivery_date >= period.from && d.delivery_date <= period.to);
  const inPeriodE = es.filter((e) => e.expense_date >= period.from && e.expense_date <= period.to);
  const catSum = categories.reduce((a, c) => a + c.amount, 0);
  const siteRev = sites.reduce((a, s) => a + s.revenue, 0);
  const siteTons = sites.reduce((a, s) => a + s.tons, 0);
  const siteCost = sites.reduce((a, s) => a + s.cost, 0);
  const prodTons = products.reduce((a, p) => a + p.actualTons, 0);
  const tAggTons = tAgg.tons;
  const siteArea = sites.reduce((a, s) => a + s.areaRai, 0);
  const noAmount = inPeriodD.filter((d) => d.total_amount === null || d.total_amount === undefined).length;
  const noTons = inPeriodD.filter((d) => !n(d.net_weight_tons)).length;
  const checks: Check[] = [
    { label: "รายได้รวม = ผลรวมรายพื้นที่", ok: close(main.revenue, siteRev), detail: `${fmt(main.revenue)} / ${fmt(siteRev)} บาท` },
    { label: "ต้นทุนรวม = ผลรวมทุกหมวด", ok: close(main.cost, catSum), detail: `${fmt(main.cost)} / ${fmt(catSum)} บาท` },
    { label: "ต้นทุนรวม = แปลง + ส่วนกลาง", ok: close(main.cost, main.plantationCost + main.centralCost), detail: `${fmt(main.plantationCost)} + ${fmt(main.centralCost)}` },
    { label: "ต้นทุนรวม = ผลรวมรายพื้นที่", ok: close(main.cost, siteCost), detail: `${fmt(main.cost)} / ${fmt(siteCost)} บาท` },
    { label: "กำไรสุทธิ = รายได้ − ต้นทุน", ok: true, detail: `${fmt(main.revenue)} − ${fmt(main.cost)} = ${fmt(main.revenue - main.cost)}` },
    { label: "ตันส่งมอบ = ผลรวมรายพื้นที่", ok: close(main.tons, siteTons), detail: `${fmt(main.tons)} / ${fmt(siteTons)} ตัน` },
    { label: "ตันราย Product = ตันรวมช่วงเป้า", ok: close(tAggTons, prodTons), detail: `${fmt(tAggTons)} / ${fmt(prodTons)} ตัน` },
    { label: "พื้นที่รวม = ผลรวมรายพื้นที่", ok: Math.abs(totalRai - siteArea) < 0.5, detail: `${fmt(totalRai)} / ${fmt(siteArea)} ไร่` },
    { label: "ใบส่งมอบมีน้ำหนักและยอดเงินครบ", ok: noAmount === 0 && noTons === 0, detail: noAmount || noTons ? `ไม่มียอดเงิน ${noAmount} · ไม่มีน้ำหนัก ${noTons} รายการ` : `${inPeriodD.length} รายการ` },
    { label: "ค่าใช้จ่ายมีหมวดครบ", ok: inPeriodE.every((e) => !!e.category), detail: `${inPeriodE.length} รายการ` },
  ];

  const stamps = [...ds, ...es].map((r) => r.created_at).filter(Boolean).sort() as string[];

  return {
    period,
    plantName: selectedPlant ? selectedPlant.source || selectedPlant.name : "ทุก Plant",
    plantCode: selectedPlant?.code ?? null,
    generatedAt: new Date().toISOString(),
    lastUpdated: stamps.at(-1) ?? null,
    showProfit,
    kpi,
    target,
    categories,
    trend,
    overallProgress,
    totalRai,
    plotCount,
    stages,
    products,
    sites,
    checks,
  };
}

/** Step 29b links (expense → activity group) summed per stage; null if that SQL isn't run. */
async function loadStageCosts(supabase: SupabaseClient, plantId: string | null): Promise<Map<number, number> | null> {
  const { data: links, error } = await supabase.from("activity_expense_links").select("expense_id, activity_group_id").range(0, 9999);
  if (error || !links?.length) return null;
  const groups = [...new Set(links.map((l) => l.activity_group_id as string))];
  const expIds = links.map((l) => l.expense_id as string);
  const stageOf = new Map<string, number>();
  const amount = new Map<string, number>();
  for (let i = 0; i < groups.length; i += 200) {
    let q = supabase.from("activities").select("group_id, stage_index").in("group_id", groups.slice(i, i + 200));
    if (plantId) q = q.eq("plant_id", plantId);
    const { data } = await q;
    for (const a of data ?? []) stageOf.set(a.group_id as string, n(a.stage_index));
  }
  for (let i = 0; i < expIds.length; i += 200) {
    const { data } = await supabase.from("expenses").select("id, amount").in("id", expIds.slice(i, i + 200));
    for (const e of data ?? []) amount.set(e.id as string, n(e.amount));
  }
  const out = new Map<number, number>();
  for (const l of links) {
    const s = stageOf.get(l.activity_group_id as string);
    if (s === undefined || s < 0 || s >= STAGES.length) continue;
    out.set(s, (out.get(s) ?? 0) + (amount.get(l.expense_id as string) ?? 0));
  }
  return out;
}
