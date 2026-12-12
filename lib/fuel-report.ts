import type { SupabaseClient } from "@supabase/supabase-js";
import { loadStock, type StockBalance } from "@/lib/fuel-draws";
import {
  isStockType,
  loadFuelMachines,
  loadFuelPurposes,
  type FuelPurpose,
  parseAllocation,
  purposeInfo,
  purposeOf,
  round2,
  UNKNOWN_PURPOSE,
  vehicleTypeMap,
  vehicleTypeOf,
  VEHICLE_TYPES,
} from "@/lib/fuel";

/**
 * Step 30 — น้ำมัน ÷ ตันที่ตัด.
 * Fuel is filled straight into the machines (tid 2026-12-12), so a fuel expense's date is the day it was used.
 * Use = the expense's per-machine allocation; the part not allocated to any machine is "ไม่ระบุรถ".
 * Tons = deliveries.net_weight_tons by delivery_date; on days without deliveries, harvest activity tons (same rule as lib/cut-cost.ts).
 */

export const NO_MACHINE = "ไม่ระบุรถ";
export const VEHICLE_ROWS: string[] = [...VEHICLE_TYPES, NO_MACHINE];

export interface FuelUse {
  date: string;
  /** bill = filled straight from a fuel expense; draw = taken from the gallon stock (step 30b) */
  source: "bill" | "draw";
  /** expense id (bill) or fuel_draws id (draw) */
  expenseId: string;
  machine: string;
  vehicleType: string;
  purpose: string;
  forCut: boolean;
  baht: number;
  /** null when the expense has no price per liter */
  liters: number | null;
  plotName: string | null;
  note: string | null;
}

export interface FuelPlan {
  vehicleType: string;
  purpose: string;
  bahtPerTon: number | null;
  litersPerTon: number | null;
}

export interface FuelReportData {
  uses: FuelUse[];
  /** date → { baht, liters } bought */
  purchases: Record<string, { baht: number; liters: number }>;
  /** date → tons cut */
  tons: Record<string, number>;
  plans: FuelPlan[];
  /** false = fuel_plans table missing (step-30 SQL not run) */
  plansReady: boolean;
  /** false = vehicle_type column missing */
  typesReady: boolean;
  /** step 30b: gallon stock of the shown plant(s) */
  stock: StockBalance | null;
  /** date → baht/liters bought into the gallon stock */
  stockIn: Record<string, { baht: number; liters: number }>;
  drawsReady: boolean;
  /** step 30e: ค่าซ่อม (หมวดที่มีคำว่า ซ่อม) since the start of the year */
  repairs: { id: string; date: string; baht: number; category: string; description: string }[];
  /** step 30c: active jobs (editable in settings) */
  purposes: FuelPurpose[];
  since: string;
}

/** Plan rows offered even before any data: cutting truck, tractor in-field + transport, trucks */
export const DEFAULT_PLAN_KEYS: [string, string][] = [
  ["รถตัด", "ตัดหญ้า"],
  ["เครื่องตัดหญ้า", "ตัดหญ้า"],
  ["แทรคเตอร์", "ทอยหญ้าขึ้นรถ"],
  ["แทรคเตอร์", "ขนส่งไปหาลูกค้า"],
  ["รถบรรทุก/ขนส่ง", "ขนส่งไปหาลูกค้า"],
];

export async function loadFuelReport(
  supabase: SupabaseClient,
  opts: { since: string; plantId: string | null },
): Promise<FuelReportData> {
  const { since, plantId } = opts;
  let exp = supabase
    .from("expenses")
    .select("id, expense_date, plant_id, sub_plot_id, amount, fuel_price_per_liter, fuel_allocation")
    .gte("expense_date", since)
    .like("category", "%น้ำมัน%")
    .order("expense_date")
    .limit(10000);
  let del = supabase.from("deliveries").select("delivery_date, net_weight_tons").gte("delivery_date", since).limit(20000);
  let act = supabase
    .from("activities")
    .select("actual_date, tons")
    .gte("actual_date", since)
    .not("tons", "is", null)
    .limit(20000);
  if (plantId) {
    exp = exp.eq("plant_id", plantId);
    del = del.eq("plant_id", plantId);
    act = act.eq("plant_id", plantId);
  }

  let rep = supabase
    .from("expenses")
    .select("id, expense_date, amount, category, description")
    .gte("expense_date", since)
    .like("category", "%ซ่อม%")
    .order("expense_date")
    .limit(10000);
  if (plantId) rep = rep.eq("plant_id", plantId);

  const [machineList, expRes, delRes, actRes, plotRes, planRes, st, purposeList, repRes] = await Promise.all([
    loadFuelMachines(supabase),
    exp,
    del,
    act,
    supabase.from("sub_plots").select("id, name"),
    supabase.from("fuel_plans").select("vehicle_type, purpose, baht_per_ton, liters_per_ton"),
    loadStock(supabase, plantId),
    loadFuelPurposes(supabase),
    rep,
  ]);
  const purposes = purposeList.list;
  if (expRes.error) throw new Error(`โหลดค่าน้ำมันไม่สำเร็จ: ${expRes.error.message}`);

  const types = vehicleTypeMap(machineList);
  const plotName = new Map(((plotRes.data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));

  const uses: FuelUse[] = [];
  const purchases: FuelReportData["purchases"] = {};
  const stockIn: FuelReportData["stockIn"] = {};
  type Row = {
    id: string;
    expense_date: string;
    sub_plot_id: string | null;
    amount: number | string;
    fuel_price_per_liter: number | string | null;
    fuel_allocation: unknown;
  };
  for (const e of (expRes.data ?? []) as Row[]) {
    const date = e.expense_date.slice(0, 10);
    const amount = Number(e.amount) || 0;
    const price = Number(e.fuel_price_per_liter) || 0;
    const lit = (b: number) => (price > 0 ? b / price : null);
    const p = (purchases[date] ??= { baht: 0, liters: 0 });
    p.baht += amount;
    p.liters += lit(amount) ?? 0;

    const alloc = parseAllocation(e.fuel_allocation);
    const plot = e.sub_plot_id ? (plotName.get(e.sub_plot_id) ?? null) : null;
    for (const a of alloc) {
      const vt = vehicleTypeOf(types, a.machine);
      if (isStockType(vt)) {
        const si = (stockIn[date] ??= { baht: 0, liters: 0 });
        si.baht += a.amount;
        si.liters += lit(a.amount) ?? 0;
        continue;
      }
      const purpose = purposeOf(a, vt);
      uses.push({
        date,
        source: "bill",
        expenseId: e.id,
        machine: a.machine,
        vehicleType: vt,
        purpose,
        forCut: purposeInfo(purpose, purposes).forCut,
        baht: a.amount,
        liters: lit(a.amount),
        plotName: plot,
        note: a.note && a.note !== purpose ? a.note : null,
      });
    }
    const rest = round2(amount - alloc.reduce((s, a) => s + a.amount, 0));
    if (rest > 0.009) {
      uses.push({
        date,
        source: "bill",
        expenseId: e.id,
        machine: NO_MACHINE,
        vehicleType: NO_MACHINE,
        purpose: UNKNOWN_PURPOSE,
        forCut: false,
        baht: rest,
        liters: lit(rest),
        plotName: plot,
        note: null,
      });
    }
  }

  for (const d of st.draws) {
    if (d.date < since) continue;
    const vt = vehicleTypeOf(types, d.machine);
    const purpose = d.purpose && d.purpose !== UNKNOWN_PURPOSE ? d.purpose : purposeOf({ machine: d.machine, amount: d.baht, note: d.note ?? undefined }, vt);
    uses.push({
      date: d.date,
      source: "draw",
      expenseId: d.id,
      machine: d.machine,
      vehicleType: vt,
      purpose,
      forCut: purposeInfo(purpose, purposes).forCut,
      baht: d.baht,
      liters: d.liters,
      plotName: d.subPlotId ? (plotName.get(d.subPlotId) ?? null) : null,
      note: d.note,
    });
  }
  uses.sort((a, b) => a.date.localeCompare(b.date));

  const delivered = new Map<string, number>();
  const harvest = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const d of (delRes.error ? [] : (delRes.data ?? [])) as { delivery_date: string; net_weight_tons: number | string }[]) {
    const t = Number(d.net_weight_tons) || 0;
    if (t > 0) add(delivered, d.delivery_date.slice(0, 10), t);
  }
  for (const a of (actRes.error ? [] : (actRes.data ?? [])) as { actual_date: string | null; tons: number | string | null }[]) {
    const t = Number(a.tons) || 0;
    if (a.actual_date && t > 0) add(harvest, a.actual_date.slice(0, 10), t);
  }
  const tons: Record<string, number> = {};
  for (const date of new Set([...delivered.keys(), ...harvest.keys()])) {
    const t = (delivered.get(date) ?? 0) > 0 ? delivered.get(date)! : (harvest.get(date) ?? 0);
    if (t > 0) tons[date] = Math.round(t * 1000) / 1000;
  }

  const plansReady = !planRes.error;
  const plans: FuelPlan[] = plansReady
    ? (
        (planRes.data ?? []) as {
          vehicle_type: string;
          purpose: string;
          baht_per_ton: number | string | null;
          liters_per_ton: number | string | null;
        }[]
      ).map((p) => ({
        vehicleType: p.vehicle_type,
        purpose: p.purpose,
        bahtPerTon: p.baht_per_ton == null ? null : Number(p.baht_per_ton),
        litersPerTon: p.liters_per_ton == null ? null : Number(p.liters_per_ton),
      }))
    : [];

  return {
    uses,
    purchases,
    tons,
    plans,
    plansReady,
    typesReady: machineList.machines.some((m) => m.vehicleTypeSet),
    stock: plantId ? (st.stock[plantId] ?? null) : sumStock(Object.values(st.stock)),
    stockIn,
    drawsReady: st.ready,
    purposes,
    repairs: ((repRes.error ? [] : repRes.data) ?? []).map((r) => ({
      id: r.id as string,
      date: String(r.expense_date).slice(0, 10),
      baht: Number(r.amount) || 0,
      category: r.category as string,
      description: (r.description as string) ?? "",
    })),
    since,
  };
}

/* ----------------------------- date helpers ----------------------------- */

const DAY = 86_400_000;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, n: number): string {
  return toIso(new Date(toDate(iso).getTime() + n * DAY));
}

/** Monday of the week containing iso (weeks run Monday–Sunday) */
export function mondayOf(iso: string): string {
  const dow = (toDate(iso).getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}

export interface Period {
  key: string;
  label: string;
  from: string;
  to: string;
}

const dm = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
const mOnly = new Intl.DateTimeFormat("th-TH", { month: "short", timeZone: "UTC" });
const dOnly = new Intl.DateTimeFormat("th-TH", { day: "numeric", timeZone: "UTC" });

export function weekLabel(from: string): string {
  const to = addDays(from, 6);
  const a = toDate(from);
  const b = toDate(to);
  return a.getUTCMonth() === b.getUTCMonth() ? `${dOnly.format(a)}–${dm.format(b)}` : `${dm.format(a)}–${dm.format(b)}`;
}

export function lastWeeks(today: string, n: number): Period[] {
  const thisMon = mondayOf(today);
  return Array.from({ length: n }, (_, i) => {
    const from = addDays(thisMon, -7 * (n - 1 - i));
    return { key: from, label: weekLabel(from), from, to: addDays(from, 6) };
  });
}

export function monthsOfYear(today: string): Period[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return Array.from({ length: m }, (_, i) => {
    const from = `${y}-${String(i + 1).padStart(2, "0")}-01`;
    const next = i + 1 === 12 ? `${y + 1}-01-01` : `${y}-${String(i + 2).padStart(2, "0")}-01`;
    return { key: from.slice(0, 7), label: mOnly.format(toDate(from)), from, to: addDays(next, -1) };
  });
}

export const inPeriod = (date: string, p: { from: string; to: string }) => date >= p.from && date <= p.to;

/* ----------------------------- aggregation ----------------------------- */

export interface Sum {
  baht: number;
  liters: number;
  /** some rows had no price per liter → liters is a lower bound */
  litersPartial: boolean;
}

export function sumUses(list: FuelUse[]): Sum {
  let baht = 0;
  let liters = 0;
  let partial = false;
  for (const u of list) {
    baht += u.baht;
    if (u.liters == null) partial = true;
    else liters += u.liters;
  }
  return { baht, liters, litersPartial: partial };
}

export function tonsIn(tons: Record<string, number>, p: { from: string; to: string }): number {
  let t = 0;
  for (const [d, v] of Object.entries(tons)) if (inPeriod(d, p)) t += v;
  return t;
}

export function purchasesIn(purchases: FuelReportData["purchases"], p: { from: string; to: string }) {
  let baht = 0;
  let liters = 0;
  for (const [d, v] of Object.entries(purchases)) {
    if (!inPeriod(d, p)) continue;
    baht += v.baht;
    liters += v.liters;
  }
  return { baht, liters };
}

export const perTon = (v: number, tons: number): number | null => (tons > 0 ? v / tons : null);

export function planFor(plans: FuelPlan[], vehicleType: string, purpose: string): FuelPlan | null {
  return plans.find((p) => p.vehicleType === vehicleType && p.purpose === purpose) ?? null;
}

/** Combined plan บาท/ตัน for all cutting work (sum of the cut-related plan rows that have a value) */
export function totalCutPlan(plans: FuelPlan[], purposes: FuelPurpose[]): { baht: number | null; liters: number | null } {
  const rows = plans.filter((p) => purposeInfo(p.purpose, purposes).forCut);
  const b = rows.filter((p) => p.bahtPerTon != null);
  const l = rows.filter((p) => p.litersPerTon != null);
  return {
    baht: b.length ? b.reduce((s, p) => s + (p.bahtPerTon ?? 0), 0) : null,
    liters: l.length ? l.reduce((s, p) => s + (p.litersPerTon ?? 0), 0) : null,
  };
}

/** Occurrence = one machine doing one job on one day */
export interface OccurrenceRow {
  purpose: string;
  count: number;
  baht: number;
  liters: number;
  /** average tons cut per occurrence (cut jobs only) */
  tonsPer: number | null;
}

export function occurrences(uses: FuelUse[], tons: Record<string, number>, p: { from: string; to: string }, purposes: FuelPurpose[]): OccurrenceRow[] {
  const groups = new Map<string, { purpose: string; keys: Set<string>; dates: string[]; baht: number; liters: number }>();
  for (const u of uses) {
    if (!inPeriod(u.date, p) || u.machine === NO_MACHINE) continue;
    const g = groups.get(u.purpose) ?? { purpose: u.purpose, keys: new Set<string>(), dates: [], baht: 0, liters: 0 };
    const k = `${u.date}|${u.machine}`;
    if (!g.keys.has(k)) {
      g.keys.add(k);
      g.dates.push(u.date);
    }
    g.baht += u.baht;
    g.liters += u.liters ?? 0;
    groups.set(u.purpose, g);
  }
  const order = [...purposes.map((x) => x.key), UNKNOWN_PURPOSE];
  return [...groups.values()]
    .sort((a, b) => order.indexOf(a.purpose) - order.indexOf(b.purpose))
    .map((g) => {
      const count = g.keys.size;
      const forCut = purposeInfo(g.purpose, purposes).forCut;
      const t = g.dates.reduce((s, d) => s + (tons[d] ?? 0), 0);
      return {
        purpose: g.purpose,
        count,
        baht: g.baht / count,
        liters: g.liters / count,
        tonsPer: forCut && t > 0 ? t / count : null,
      };
    });
}

function sumStock(list: StockBalance[]): StockBalance | null {
  if (!list.length) return null;
  const t = list.reduce(
    (a, s) => ({ inLiters: a.inLiters + s.inLiters, inBaht: a.inBaht + s.inBaht, outLiters: a.outLiters + s.outLiters, outBaht: a.outBaht + s.outBaht }),
    { inLiters: 0, inBaht: 0, outLiters: 0, outBaht: 0 },
  );
  const liters = t.inLiters - t.outLiters;
  const baht = t.inBaht - t.outBaht;
  return { ...t, liters, baht, avgPrice: liters > 0.5 && baht > 0 ? baht / liters : null };
}
