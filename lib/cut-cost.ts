import type { SupabaseClient } from "@supabase/supabase-js";
import { cutterNames, loadFuelMachines, parseAllocation, round2 } from "@/lib/fuel";

/**
 * ค่าตัด บาท/ตัน ของแต่ละวัน (ขั้นที่ 20)
 *   = ค่าน้ำมันที่แบ่งให้ "รถตัด" ในวันนั้น (ทุก Plant)
 *   ÷ ตันของวันนั้น: น้ำหนักสุทธิที่ส่งลูกค้าทั้งวัน (ทุกใบขาย)
 *     ถ้าวันนั้นไม่มีการส่ง ใช้ตันจากกิจกรรมเก็บเกี่ยวของวันนั้นแทน
 */
export interface CutCostDay {
  date: string;
  /** Baht of fuel allocated to cutter machines that day */
  fuel: number;
  /** Tons used as the divisor */
  tons: number;
  /** Where the tons came from */
  tonSource: "delivery" | "harvest" | null;
  /** null when either side is zero */
  perTon: number | null;
}

export type CutCostMap = Record<string, CutCostDay>;

/** How far back to look (days) — keeps the query small */
export const WINDOW_DAYS = 400;

export function cutCostOf(fuel: number, tons: number): number | null {
  return fuel > 0 && tons > 0 ? round2(fuel / tons) : null;
}

export function sinceDate(): string {
  return new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
}

export const TON_SOURCE_LABEL: Record<"delivery" | "harvest", string> = {
  delivery: "ตันที่ส่งลูกค้าทั้งวัน",
  harvest: "ตันจากกิจกรรมเก็บเกี่ยว",
};

export async function loadCutCosts(supabase: SupabaseClient): Promise<{ days: CutCostMap; cutters: string[] }> {
  const since = sinceDate();

  const [machineList, fuelRes, tonRes, delivRes] = await Promise.all([
    loadFuelMachines(supabase),
    supabase.from("expenses").select("expense_date, fuel_allocation").gte("expense_date", since).like("category", "%น้ำมัน%"),
    supabase.from("activities").select("actual_date, tons").gte("actual_date", since).not("tons", "is", null),
    supabase.from("deliveries").select("delivery_date, net_weight_tons").gte("delivery_date", since),
  ]);
  const cutters = cutterNames(machineList);
  const fuel = new Map<string, number>();
  const harvest = new Map<string, number>();
  const delivered = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  // Missing columns (SQL not yet run) just mean no data
  for (const e of (fuelRes.error ? [] : (fuelRes.data ?? [])) as { expense_date: string; fuel_allocation?: unknown }[]) {
    const f = parseAllocation(e.fuel_allocation)
      .filter((a) => cutters.includes(a.machine))
      .reduce((s, a) => s + a.amount, 0);
    if (f > 0) add(fuel, e.expense_date.slice(0, 10), f);
  }
  for (const a of (tonRes.error ? [] : (tonRes.data ?? [])) as { actual_date: string | null; tons?: number | string | null }[]) {
    const t = Number(a.tons) || 0;
    if (a.actual_date && t > 0) add(harvest, a.actual_date.slice(0, 10), t);
  }
  for (const d of (delivRes.error ? [] : (delivRes.data ?? [])) as { delivery_date: string; net_weight_tons: number | string }[]) {
    const t = Number(d.net_weight_tons) || 0;
    if (t > 0) add(delivered, d.delivery_date.slice(0, 10), t);
  }

  const days: CutCostMap = {};
  for (const date of new Set([...fuel.keys(), ...harvest.keys(), ...delivered.keys()])) {
    const dTons = delivered.get(date) ?? 0;
    const hTons = harvest.get(date) ?? 0;
    const tons = Math.round((dTons > 0 ? dTons : hTons) * 1000) / 1000;
    const f = round2(fuel.get(date) ?? 0);
    days[date] = {
      date,
      fuel: f,
      tons,
      tonSource: dTons > 0 ? "delivery" : hTons > 0 ? "harvest" : null,
      perTon: cutCostOf(f, tons),
    };
  }
  return { days, cutters };
}
