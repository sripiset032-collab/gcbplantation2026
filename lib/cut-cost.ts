import type { SupabaseClient } from "@supabase/supabase-js";
import { cutterNames, loadFuelMachines, parseAllocation, round2 } from "@/lib/fuel";

/**
 * ค่าตัด บาท/ตัน ของแต่ละวัน (ขั้นที่ 20)
 *   = ค่าน้ำมันที่แบ่งให้ "รถตัด" ในวันนั้น (ทุก Plant)
 *   ÷ ตันที่ตัดได้ในวันนั้น (กิจกรรมที่ใส่ตัน ทุกแปลง)
 */
export interface CutCostDay {
  date: string;
  /** Baht of fuel allocated to cutter machines that day */
  fuel: number;
  /** Tons cut that day across all plots */
  tons: number;
  /** null when either side is zero */
  perTon: number | null;
}

export type CutCostMap = Record<string, CutCostDay>;

/** How far back to look (days) — keeps the query small */
const WINDOW_DAYS = 400;

export function cutCostOf(fuel: number, tons: number): number | null {
  return fuel > 0 && tons > 0 ? round2(fuel / tons) : null;
}

export async function loadCutCosts(supabase: SupabaseClient): Promise<{ days: CutCostMap; cutters: string[] }> {
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);

  const [machineList, fuelRes, tonRes] = await Promise.all([
    loadFuelMachines(supabase),
    supabase.from("expenses").select("expense_date, fuel_allocation").gte("expense_date", since).like("category", "%น้ำมัน%"),
    supabase.from("activities").select("actual_date, tons").gte("actual_date", since).not("tons", "is", null),
  ]);
  const cutters = cutterNames(machineList);
  const days: CutCostMap = {};
  const dayOf = (date: string) => (days[date] ??= { date, fuel: 0, tons: 0, perTon: null });

  // Missing columns (SQL not yet run) just mean no data
  for (const e of (fuelRes.error ? [] : (fuelRes.data ?? [])) as { expense_date: string; fuel_allocation?: unknown }[]) {
    const fuel = parseAllocation(e.fuel_allocation)
      .filter((a) => cutters.includes(a.machine))
      .reduce((s, a) => s + a.amount, 0);
    if (fuel > 0) dayOf(e.expense_date.slice(0, 10)).fuel += fuel;
  }
  for (const a of (tonRes.error ? [] : (tonRes.data ?? [])) as { actual_date: string | null; tons?: number | string | null }[]) {
    const tons = Number(a.tons) || 0;
    if (a.actual_date && tons > 0) dayOf(a.actual_date.slice(0, 10)).tons += tons;
  }
  for (const d of Object.values(days)) {
    d.fuel = round2(d.fuel);
    d.tons = Math.round(d.tons * 1000) / 1000;
    d.perTon = cutCostOf(d.fuel, d.tons);
  }
  return { days, cutters };
}
