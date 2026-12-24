import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePlotSplit } from "@/lib/expense-split";
import { loadFuelMachines, isStockType, parseAllocation, purposeOf, vehicleTypeMap, vehicleTypeOf } from "@/lib/fuel";
import { isWateringTask } from "@/lib/watering";

/**
 * Step 67 — คาร์บอนจากกิจกรรม (ใช้ภายใน).
 * Greenhouse gas from land preparation to the customer's gate = amount used × emission factor.
 * Fuel comes from the fuel bills and gallon draws only (activities.fuel_liters is the same fuel, so it is not added).
 * Not counted (no data in the app): hired trucks, herbicide, pump electricity, planting stems, soil carbon.
 */

/* ----------------------------- emission factors ----------------------------- */

/** kg per litre, to turn the "per kg" production factors into "per litre" (assumed densities) */
const DENSITY = { diesel: 0.84, gasoline: 0.74 };
/** IPCC AR5 100-year GWP, the set TGO uses */
const GWP_N2O = 265;

const BURN = {
  diesel: { field: 2.979, road: 2.7403 },
  gasoline: { field: 2.2688, road: 2.2373 },
};
/** kgCO2e per kg of fuel produced */
const MAKE_FUEL = { diesel: 0.3503, gasoline: 0.4006 };

export type FuelKind = keyof typeof BURN;

/** kgCO2e per litre: burning it + producing it */
export function fuelFactor(kind: FuelKind, use: "field" | "road"): number {
  return BURN[kind][use] + MAKE_FUEL[kind] * DENSITY[kind];
}

/** Fertilizer production */
const MAKE_N = 3.3036; // per kg N (urea)
const MAKE_K2O = 0.4974; // per kg K2O
const MAKE_15 = 1.5083; // per kg of 15-15-15
const MAKE_AMS = 1.5716; // per kg of 21-0-0

/** IPCC 2019, wet climate */
const EF1 = 0.016;
const EF4 = 0.014;
const EF5 = 0.011;
const LEACH = 0.24;
const GASF_UREA = 0.15;
const GASF_OTHER = 0.11;
/** CO2 released by urea in the soil: 0.20 kg C per kg urea (IPCC 2006) */
const UREA_CO2 = (0.2 * 44) / 12;

export interface Formula {
  n: number;
  p: number;
  k: number;
}

const COMMON = new Set(["46-0-0", "21-0-0", "15-15-15", "16-16-16", "16-20-0", "16-16-8", "16-8-8", "18-46-0", "0-0-60", "13-13-21", "20-10-10", "20-20-20", "25-7-7", "27-6-6", "30-0-0", "14-14-21", "8-24-24", "0-46-0", "12-24-12"]);

/** "46-0-0", "ยูเรีย", "ปุ๋ยสูตร 15-15-15" → N-P-K percentages. `strict` (free-text notes) accepts common formulas only, so dates are not read as one. */
export function parseFormula(text: string | null | undefined, strict = false): Formula | null {
  if (!text) return null;
  for (const m of text.matchAll(/(?<![\d-])(\d{1,2})\s*[-–]\s*(\d{1,2})\s*[-–]\s*(\d{1,2})(?![\d-])/g)) {
    const [n, p, k] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (strict ? !COMMON.has(`${n}-${p}-${k}`) : n + p + k === 0 || n + p + k > 90) continue;
    return { n, p, k };
  }
  return /ยูเรีย|urea/i.test(text) ? { n: 46, p: 0, k: 0 } : null;
}

export function fertilizerFactor(f: Formula): { make: number; soil: number; estimated: boolean } {
  const urea = f.n >= 45 && f.p === 0 && f.k === 0;
  const nitrogen = f.n / 100;
  const n2o = (EF1 + (urea ? GASF_UREA : GASF_OTHER) * EF4 + LEACH * EF5) * (44 / 28) * GWP_N2O;
  let make: number;
  let estimated = false;
  if (f.p === 0 && f.k === 0) make = f.n === 21 ? MAKE_AMS : nitrogen * MAKE_N;
  else if (f.n === 0 && f.p === 0) make = (f.k / 100) * MAKE_K2O;
  else {
    // no factor of its own: same emission per kg of plant food as 15-15-15
    make = ((f.n + f.p + f.k) / 45) * MAKE_15;
    estimated = !(f.n === 15 && f.p === 15 && f.k === 15);
  }
  return { make, soil: nitrogen * n2o + (urea ? UREA_CO2 : 0), estimated };
}

export interface FactorRow {
  name: string;
  value: string;
  unit: string;
  source: string;
  url: string;
}

const TGO_CFO = "https://thaicarbonlabel.tgo.or.th/index.php?lang=TH&mod=YjNKbllXNXBlbUYwYVc5dVgyVnRhWE56YVc5dQ";
const TGO_CFP = "https://thaicarbonlabel.tgo.or.th/index.php?lang=TH&mod=Y0hKdlpIVmpkSE5mWlcxcGMzTnBiMjQ9";
const PAPER = "https://ph02.tci-thaijo.org/index.php/tsujournal/article/download/257702/172542/985796";
const IPCC19 = "https://www.ipcc-nggip.iges.or.jp/public/2019rf/pdf/4_Volume4/19R_V4_Ch11_Soils_N2O_CO2.pdf";
const IPCC06 = "https://www.ipcc-nggip.iges.or.jp/public/2006gl/vol4.html";

export const FACTORS: FactorRow[] = [
  { name: "ดีเซล ใช้กับเครื่องจักรในแปลง", value: "2.9790", unit: "กก.CO₂e/ลิตร", source: "อบก. (CFO) ม.ค. 2569", url: TGO_CFO },
  { name: "ดีเซล ใช้กับรถบนถนน", value: "2.7403", unit: "กก.CO₂e/ลิตร", source: "อบก. (CFO) ม.ค. 2569", url: TGO_CFO },
  { name: "เบนซิน ในแปลง / บนถนน", value: "2.2688 / 2.2373", unit: "กก.CO₂e/ลิตร", source: "อบก. (CFO) ม.ค. 2569", url: TGO_CFO },
  { name: "ผลิตดีเซล / เบนซิน", value: "0.3503 / 0.4006", unit: "กก.CO₂e/กก.", source: "อบก. (CFP) เม.ย. 2569", url: TGO_CFP },
  { name: "ผลิตปุ๋ยยูเรีย 46-0-0", value: "3.3036", unit: "กก.CO₂e/กก. ไนโตรเจน", source: "อบก. อ้างผ่านงานวิจัยปี 2568", url: PAPER },
  { name: "ผลิตปุ๋ย 15-15-15", value: "1.5083", unit: "กก.CO₂e/กก. ปุ๋ย", source: "อบก. อ้างผ่านงานวิจัยปี 2568", url: PAPER },
  { name: "ผลิตปุ๋ย 21-0-0", value: "1.5716", unit: "กก.CO₂e/กก. ปุ๋ย", source: "อบก. อ้างผ่านงานวิจัยปี 2568", url: PAPER },
  { name: "ผลิตปุ๋ยโพแทสเซียม 0-0-60", value: "0.4974", unit: "กก.CO₂e/กก. K₂O", source: "อบก. อ้างผ่านงานวิจัยปี 2568", url: PAPER },
  { name: "ก๊าซ N₂O จากไนโตรเจนในดิน", value: "0.016", unit: "กก. N₂O-N/กก. ไนโตรเจน", source: "IPCC 2019 (พื้นที่ฝนเกิน 1,000 มม./ปี)", url: IPCC19 },
  { name: "ก๊าซ CO₂ จากยูเรียในดิน", value: "0.7333", unit: "กก.CO₂/กก. ยูเรีย", source: "IPCC 2006", url: IPCC06 },
];

/* ----------------------------- calculation ----------------------------- */

export const SOURCES = {
  field: "น้ำมัน งานในแปลง + ตัดหญ้า",
  road: "น้ำมัน ขนส่งไปหาลูกค้า",
  water: "น้ำมัน สูบน้ำ",
  soil: "ปุ๋ย ก๊าซที่ปล่อยจากดินหลังใส่",
  make: "ปุ๋ย ตอนผลิตที่โรงงานปุ๋ย",
} as const;
export type SourceKey = keyof typeof SOURCES;

export interface CarbonFuel {
  plantId: string;
  kind: FuelKind;
  liters: number;
  use: "field" | "road" | "water";
  /** true = งานตัด/ทอย: central fuel is shared by tons */
  cut: boolean;
  /** plots this fuel was recorded for (shares sum to 1); empty = central */
  plots: { id: string; share: number }[];
}

export interface CarbonWork {
  /** activities saved together share a key; fertilizer kg is the total of the whole group */
  key: string;
  plantId: string;
  plotId: string;
  taskName: string;
  date: string;
  rai: number;
  /** harvest rows do not count as field work when central fuel is shared */
  harvest: boolean;
  fertilizerKg: number | null;
  formula: Formula | null;
  fromCalendar?: boolean;
}

export interface CarbonInput {
  plots: { id: string; plantId: string; name: string; plantName: string; areaRai: number }[];
  fuels: CarbonFuel[];
  works: CarbonWork[];
  tons: { plantId: string; plotId: string; tons: number }[];
}

export interface CarbonPlot {
  id: string;
  name: string;
  plantName: string;
  areaRai: number;
  tons: number;
  kg: number;
  perTon: number | null;
  perRai: number | null;
}

export interface FertilizerGap {
  key: string;
  date: string;
  taskName: string;
  plots: string[];
  kg: number | null;
  fromCalendar: boolean;
}

export interface CarbonResult {
  totalKg: number;
  tons: number;
  /** area of the plots with recorded work, fuel or tons in the period (each plot once) */
  rai: number;
  plotCount: number;
  perTon: number | null;
  perRai: number | null;
  sources: { key: SourceKey; label: string; kg: number; amount: number; unit: string }[];
  plots: CarbonPlot[];
  /** emission that could not be put on any plot (still in the total) */
  unplacedKg: number;
  /** fertilizer jobs with no kg or no formula: counted as 0 */
  fertilizerGaps: FertilizerGap[];
  fertilizerKg: number;
  /** a compound formula without its own factor was estimated */
  estimatedFormula: boolean;
}

export function computeCarbon(input: CarbonInput): CarbonResult {
  const plotOf = new Map(input.plots.map((p) => [p.id, p]));
  const by: Record<SourceKey, { kg: number; amount: number }> = {
    field: { kg: 0, amount: 0 },
    road: { kg: 0, amount: 0 },
    water: { kg: 0, amount: 0 },
    soil: { kg: 0, amount: 0 },
    make: { kg: 0, amount: 0 },
  };
  const plotKg = new Map<string, number>();
  const plotTons = new Map<string, number>();
  const active = new Set<string>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  // weights for central fuel, per plant
  type Weights = Map<string, number>;
  const tonsW = new Map<string, Weights>();
  const waterW = new Map<string, Weights>();
  const fieldW = new Map<string, Weights>();
  const weight = (m: Map<string, Weights>, plant: string, plot: string, v: number) => {
    if (v <= 0) return;
    const w = m.get(plant) ?? new Map<string, number>();
    add(w, plot, v);
    m.set(plant, w);
  };

  for (const t of input.tons) {
    add(plotTons, t.plotId, t.tons);
    active.add(t.plotId);
    weight(tonsW, t.plantId, t.plotId, t.tons);
  }
  for (const w of input.works) {
    active.add(w.plotId);
    if (w.harvest) continue;
    weight(isWateringTask(w.taskName) ? waterW : fieldW, w.plantId, w.plotId, w.rai);
  }

  let unplacedKg = 0;
  const spread = (kg: number, parts: { id: string; share: number }[]) => {
    const total = parts.reduce((s, p) => s + p.share, 0);
    if (total <= 0) {
      unplacedKg += kg;
      return;
    }
    for (const p of parts) {
      add(plotKg, p.id, (kg * p.share) / total);
      active.add(p.id);
    }
  };

  for (const f of input.fuels) {
    const kg = f.liters * fuelFactor(f.kind, f.use === "road" ? "road" : "field");
    by[f.use].kg += kg;
    by[f.use].amount += f.liters;
    if (f.plots.length) {
      spread(kg, f.plots);
      continue;
    }
    const own = f.use === "water" ? waterW : f.cut || f.use === "road" ? tonsW : fieldW;
    const w = own.get(f.plantId) ?? tonsW.get(f.plantId);
    spread(kg, w ? [...w].map(([id, share]) => ({ id, share })) : []);
  }

  const groups = new Map<string, CarbonWork[]>();
  for (const w of input.works) {
    if (!/ปุ๋ย/.test(w.taskName) && w.fertilizerKg === null) continue;
    groups.set(w.key, [...(groups.get(w.key) ?? []), w]);
  }
  const gaps: FertilizerGap[] = [];
  let estimatedFormula = false;
  for (const [key, rows] of groups) {
    const kg = rows.find((r) => r.fertilizerKg !== null)?.fertilizerKg ?? null;
    const formula = rows.find((r) => r.formula)?.formula ?? null;
    if (kg === 0) continue;
    if (kg === null || !formula) {
      gaps.push({
        key,
        date: rows[0].date,
        taskName: rows[0].taskName,
        plots: rows.map((r) => plotOf.get(r.plotId)?.name ?? "").filter(Boolean),
        kg,
        fromCalendar: rows[0].fromCalendar === true,
      });
      continue;
    }
    const f = fertilizerFactor(formula);
    if (f.estimated) estimatedFormula = true;
    by.soil.kg += kg * f.soil;
    by.soil.amount += kg;
    by.make.kg += kg * f.make;
    by.make.amount += kg;
    const byRai = rows.every((r) => r.rai > 0);
    spread(kg * (f.soil + f.make), rows.map((r) => ({ id: r.plotId, share: byRai ? r.rai : 1 })));
  }

  const totalKg = Object.values(by).reduce((s, x) => s + x.kg, 0);
  const tons = [...plotTons.values()].reduce((s, x) => s + x, 0);
  const plots: CarbonPlot[] = [...active]
    .map((id) => {
      const p = plotOf.get(id);
      const kg = plotKg.get(id) ?? 0;
      const t = plotTons.get(id) ?? 0;
      const area = p?.areaRai ?? 0;
      return { id, name: p?.name ?? "ไม่ทราบแปลง", plantName: p?.plantName ?? "", areaRai: area, tons: t, kg, perTon: t > 0 ? kg / t : null, perRai: area > 0 ? kg / area : null };
    })
    .sort((a, b) => (b.perTon ?? -1) - (a.perTon ?? -1) || b.kg - a.kg);
  const rai = plots.reduce((s, p) => s + p.areaRai, 0);

  return {
    totalKg,
    tons,
    rai,
    plotCount: plots.length,
    perTon: tons > 0 ? totalKg / tons : null,
    perRai: rai > 0 ? totalKg / rai : null,
    sources: (Object.keys(SOURCES) as SourceKey[])
      .map((key) => ({ key, label: SOURCES[key], kg: by[key].kg, amount: by[key].amount, unit: key === "soil" || key === "make" ? "กก. ปุ๋ย" : "ลิตร" }))
      .sort((a, b) => b.kg - a.kg),
    plots,
    unplacedKg,
    fertilizerGaps: gaps.sort((a, b) => b.date.localeCompare(a.date)),
    fertilizerKg: by.soil.amount,
    estimatedFormula,
  };
}

/* ----------------------------- period ----------------------------- */

export const PERIODS = [
  { key: "m", label: "เดือนนี้" },
  { key: "pm", label: "เดือนก่อน" },
  { key: "3m", label: "3 เดือน" },
  { key: "y", label: "ปีนี้" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

const monthFmt = new Intl.DateTimeFormat("th-TH", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Whole months, e.g. 3m on 24 Dec = 1 Oct – 31 Dec */
export function carbonPeriod(key: PeriodKey, today: string): { from: string; to: string; label: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const start = key === "y" ? new Date(Date.UTC(y, 0, 1)) : new Date(Date.UTC(y, key === "pm" ? m - 1 : key === "3m" ? m - 2 : m, 1));
  const end = key === "pm" ? new Date(Date.UTC(y, m, 0)) : new Date(Date.UTC(y, m + 1, 0));
  const a = monthFmt.format(start);
  const b = monthFmt.format(end);
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), label: a === b ? a : `${a} – ${b}` };
}

/* ----------------------------- loading ----------------------------- */

type Row = Record<string, unknown>;
type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Supabase returns at most 1,000 rows per request, so read page by page. */
async function fetchAll(page: (from: number, to: number) => Page): Promise<{ rows: Row[]; error: string | null }> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) return { rows, error: error.message };
    const got = (data ?? []) as Row[];
    rows.push(...got);
    if (got.length < 1000) return { rows, error: null };
  }
}

const num = (v: unknown) => Number(v) || 0;
const day = (v: unknown) => String(v ?? "").slice(0, 10);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Step 50 balancing deliveries: real tons of old months, but with no fuel or fertilizer recorded */
const isAdjustment = (customer: unknown) => str(customer).startsWith("ปรับยอดรายเดือน");

export interface CarbonData {
  result: CarbonResult;
  /** fuel money without a price per litre: litres unknown, counted as 0 */
  fuelNoLiters: { count: number; baht: number };
  /** money spent on fertilizer bills in the period */
  fertilizerBaht: number;
  adjustmentTons: number;
}

export async function loadCarbon(
  supabase: SupabaseClient,
  opts: { from: string; to: string; plants: { id: string; name: string }[] },
): Promise<CarbonData> {
  const { from, to } = opts;
  const ids = opts.plants.map((p) => p.id);
  const plantName = new Map(opts.plants.map((p) => [p.id, p.name]));

  const [machines, plotRes, expRes, fertRes, drawRes, delRes, actRes, logRes, linkRes] = await Promise.all([
    loadFuelMachines(supabase),
    fetchAll((a, b) => supabase.from("sub_plots").select("id, plant_id, name, area_rai").in("plant_id", ids).order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("expenses").select("*").in("plant_id", ids).gte("expense_date", from).lte("expense_date", to).like("category", "%น้ำมัน%").order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("expenses").select("id, amount").in("plant_id", ids).gte("expense_date", from).lte("expense_date", to).like("category", "%ปุ๋ย%").order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("fuel_draws").select("*").in("plant_id", ids).gte("draw_date", from).lte("draw_date", to).order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("deliveries").select("id, plant_id, sub_plot_id, customer_name, delivery_date, net_weight_tons").in("plant_id", ids).gte("delivery_date", from).lte("delivery_date", to).order("id").range(a, b)),
    // select("*"): the detail columns come from the step 29b SQL
    fetchAll((a, b) => supabase.from("activities").select("*").in("plant_id", ids).gte("actual_date", from).lte("actual_date", to).order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("crop_task_logs").select("*").in("plant_id", ids).gte("done_date", from).lte("done_date", to).not("amount_kg", "is", null).order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("activity_expense_links").select("expense_id, activity_group_id").order("expense_id").range(a, b)),
  ]);
  // the optional tables (draws, calendar logs, links) may be missing; the main ones may not
  for (const r of [plotRes, expRes, delRes, actRes]) if (r.error) throw new Error(`โหลดข้อมูลคาร์บอนไม่สำเร็จ: ${r.error}`);

  // plots of each delivery that is split over several plots
  const splits = new Map<string, { plotId: string; tons: number }[]>();
  const delIds = delRes.rows.map((d) => str(d.id));
  for (let i = 0; i < delIds.length; i += 100) {
    const part = delIds.slice(i, i + 100);
    const r = await fetchAll((a, b) => supabase.from("delivery_plots").select("delivery_id, sub_plot_id, tons").in("delivery_id", part).order("delivery_id").order("sub_plot_id").range(a, b));
    if (r.error) throw new Error(`โหลดข้อมูลคาร์บอนไม่สำเร็จ: ${r.error}`);
    for (const s of r.rows) splits.set(str(s.delivery_id), [...(splits.get(str(s.delivery_id)) ?? []), { plotId: str(s.sub_plot_id), tons: num(s.tons) }]);
  }

  const plots = plotRes.rows.map((p) => ({ id: str(p.id), plantId: str(p.plant_id), name: str(p.name), plantName: plantName.get(str(p.plant_id)) ?? "", areaRai: num(p.area_rai) }));
  const areaOf = new Map(plots.map((p) => [p.id, p.areaRai]));

  const acts = actRes.rows.filter((a) => a.status_hold !== "ยกเลิก");
  const adjustmentIds = new Set(delRes.rows.filter((d) => isAdjustment(d.customer_name)).map((d) => str(d.id)));
  const works: CarbonWork[] = acts
    .filter((a) => !adjustmentIds.has(str(a.delivery_id)))
    .map((a) => ({
      key: str(a.group_id) || str(a.id),
      plantId: str(a.plant_id),
      plotId: str(a.sub_plot_id),
      taskName: str(a.task_name),
      date: day(a.actual_date),
      rai: a.actual_rai == null ? areaOf.get(str(a.sub_plot_id)) ?? 0 : num(a.actual_rai),
      harvest: !!a.delivery_id || num(a.stage_index) === 3,
      fertilizerKg: a.fertilizer_kg == null ? null : num(a.fertilizer_kg),
      formula: parseFormula(str(a.fertilizer_type)) ?? parseFormula(str(a.task_name)) ?? parseFormula(str(a.result_note), true),
    }));

  // fertilizer recorded only in the calendar; a daily report also creates an activity for the same plot and day
  const covered = new Set(works.filter((w) => /ปุ๋ย/.test(w.taskName)).map((w) => `${w.plotId}|${w.date}`));
  for (const l of logRes.rows) {
    if (l.skipped === true || l.answer === false) continue;
    const plotId = str(l.sub_plot_id);
    const date = day(l.done_date);
    if (covered.has(`${plotId}|${date}`)) continue;
    works.push({
      key: `log-${str(l.id)}`,
      plantId: str(l.plant_id),
      plotId,
      taskName: "ใส่ปุ๋ย (ปฏิทินงาน)",
      date,
      rai: areaOf.get(plotId) ?? 0,
      harvest: false,
      fertilizerKg: num(l.amount_kg),
      formula: parseFormula(str(l.note), true),
      fromCalendar: true,
    });
  }

  // tons: deliveries; on days a plant has none, tons typed in a harvest activity (same rule as the fuel page)
  const tons: CarbonInput["tons"] = [];
  const sold = new Set<string>();
  let adjustmentTons = 0;
  for (const d of delRes.rows) {
    const t = num(d.net_weight_tons);
    if (adjustmentIds.has(str(d.id))) {
      adjustmentTons += t;
      continue;
    }
    const plantId = str(d.plant_id);
    sold.add(`${plantId}|${day(d.delivery_date)}`);
    for (const p of splits.get(str(d.id)) ?? [{ plotId: str(d.sub_plot_id), tons: t }]) tons.push({ plantId, plotId: p.plotId, tons: p.tons });
  }
  for (const a of acts) {
    if (a.delivery_id || a.tons == null || sold.has(`${str(a.plant_id)}|${day(a.actual_date)}`)) continue;
    if (num(a.tons) > 0) tons.push({ plantId: str(a.plant_id), plotId: str(a.sub_plot_id), tons: num(a.tons) });
  }

  // fuel
  const types = vehicleTypeMap(machines);
  const groupPlots = new Map<string, { id: string; share: number }[]>();
  for (const w of works) if (!w.fromCalendar) groupPlots.set(w.key, [...(groupPlots.get(w.key) ?? []), { id: w.plotId, share: w.rai || 1 }]);
  const linkOf = new Map(linkRes.rows.map((l) => [str(l.expense_id), str(l.activity_group_id)]));
  const jobOf = (purpose: string, vehicle: string): Pick<CarbonFuel, "use" | "cut"> => {
    if (/ขนส่ง/.test(purpose)) return { use: "road", cut: false };
    if (/น้ำ/.test(purpose) || (vehicle === "ปั๊มน้ำ" && !purpose)) return { use: "water", cut: false };
    return { use: "field", cut: /ตัด|ทอย/.test(purpose) };
  };
  const fuels: CarbonFuel[] = [];
  const noLiters = { count: 0, baht: 0 };
  for (const e of expRes.rows) {
    const price = num(e.fuel_price_per_liter);
    const amount = num(e.amount);
    const kind: FuelKind = str(e.fuel_type).includes("เบนซิน") ? "gasoline" : "diesel";
    const split = parsePlotSplit(e.plot_split);
    const linked = groupPlots.get(linkOf.get(str(e.id)) ?? "");
    const where = split ? split.plots.map((p) => ({ id: p.sub_plot_id, share: p.share })) : e.sub_plot_id ? [{ id: str(e.sub_plot_id), share: 1 }] : linked ?? [];
    const alloc = parseAllocation(e.fuel_allocation);
    const parts = alloc
      .filter((a) => !isStockType(vehicleTypeOf(types, a.machine)))
      .map((a) => ({ baht: a.amount, ...jobOf(purposeOf(a, vehicleTypeOf(types, a.machine)), vehicleTypeOf(types, a.machine)) }));
    const rest = amount - alloc.reduce((s, a) => s + a.amount, 0);
    if (rest > 0.009) parts.push({ baht: rest, use: "field", cut: false });
    if (!(price > 0)) {
      const baht = parts.reduce((s, p) => s + p.baht, 0);
      if (baht > 0) {
        noLiters.count += 1;
        noLiters.baht += baht;
      }
      continue;
    }
    for (const p of parts) fuels.push({ plantId: str(e.plant_id), kind, liters: p.baht / price, use: p.use, cut: p.cut, plots: where });
  }
  for (const d of drawRes.rows) {
    const vehicle = vehicleTypeOf(types, str(d.machine));
    const purpose = purposeOf({ machine: str(d.machine), amount: 0, purpose: str(d.purpose), note: str(d.note) }, vehicle);
    // the gallon stock does not keep the fuel type; it is counted as diesel
    fuels.push({ plantId: str(d.plant_id), kind: "diesel", liters: num(d.liters), ...jobOf(purpose, vehicle), plots: d.sub_plot_id ? [{ id: str(d.sub_plot_id), share: 1 }] : [] });
  }

  return {
    result: computeCarbon({ plots, fuels, works, tons }),
    fuelNoLiters: noLiters,
    fertilizerBaht: fertRes.rows.reduce((s, r) => s + num(r.amount), 0),
    adjustmentTons,
  };
}
