import type { SupabaseClient } from "@supabase/supabase-js";
import { isStockType, loadFuelMachines, loadFuelPurposes, parseAllocation, vehicleTypeMap, vehicleTypeOf, type FuelPurpose, type VehicleType } from "@/lib/fuel";

/**
 * Step 30b — น้ำมันในแกลลอน/สต็อก.
 * Stock in  = fuel expense money allocated to a machine of type แกลลอน/สต็อก (liters = baht ÷ price of that bill).
 * Stock out = rows of fuel_draws (liters, baht at the stock's average cost when drawn).
 */

export interface StockBalance {
  inLiters: number;
  inBaht: number;
  outLiters: number;
  outBaht: number;
  liters: number;
  baht: number;
  /** average cost of what is left (falls back to the last stock-in price) */
  avgPrice: number | null;
}

export interface FuelDraw {
  id: string;
  date: string;
  plantId: string;
  subPlotId: string | null;
  machine: string;
  purpose: string | null;
  liters: number;
  baht: number;
  note: string | null;
  createdBy: string;
}

export interface DrawOptions {
  ready: boolean;
  today: string;
  plants: { id: string; name: string }[];
  subPlots: { id: string; plantId: string; name: string }[];
  machines: { name: string; type: VehicleType }[];
  stock: Record<string, StockBalance>;
  purposes: FuelPurpose[];
  recent: (FuelDraw & { plotName: string | null; plantName: string })[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function loadStock(supabase: SupabaseClient, plantId?: string | null): Promise<{ ready: boolean; stock: Record<string, StockBalance>; draws: FuelDraw[] }> {
  let exp = supabase.from("expenses").select("expense_date, plant_id, fuel_price_per_liter, fuel_allocation").like("category", "%น้ำมัน%").order("expense_date").limit(20000);
  let dr = supabase.from("fuel_draws").select("*").order("draw_date").limit(20000);
  if (plantId) {
    exp = exp.eq("plant_id", plantId);
    dr = dr.eq("plant_id", plantId);
  }
  const [machineList, expRes, drawRes] = await Promise.all([loadFuelMachines(supabase), exp, dr]);
  const types = vehicleTypeMap(machineList);
  const stock: Record<string, StockBalance & { lastPrice: number | null }> = {};
  const get = (p: string) => (stock[p] ??= { inLiters: 0, inBaht: 0, outLiters: 0, outBaht: 0, liters: 0, baht: 0, avgPrice: null, lastPrice: null });

  for (const e of (expRes.data ?? []) as { plant_id: string; fuel_price_per_liter: number | string | null; fuel_allocation: unknown }[]) {
    const price = Number(e.fuel_price_per_liter) || 0;
    for (const a of parseAllocation(e.fuel_allocation)) {
      if (!isStockType(vehicleTypeOf(types, a.machine))) continue;
      const s = get(e.plant_id);
      s.inBaht += a.amount;
      if (price > 0) {
        s.inLiters += a.amount / price;
        s.lastPrice = price;
      }
    }
  }
  const ready = !drawRes.error;
  const draws: FuelDraw[] = ready
    ? (drawRes.data ?? []).map((d) => ({
        id: d.id as string,
        date: String(d.draw_date).slice(0, 10),
        plantId: d.plant_id as string,
        subPlotId: (d.sub_plot_id as string | null) ?? null,
        machine: d.machine as string,
        purpose: (d.purpose as string | null) ?? null,
        liters: Number(d.liters) || 0,
        baht: Number(d.baht) || 0,
        note: (d.note as string | null) ?? null,
        createdBy: d.created_by as string,
      }))
    : [];
  for (const d of draws) {
    const s = get(d.plantId);
    s.outLiters += d.liters;
    s.outBaht += d.baht;
  }
  const out: Record<string, StockBalance> = {};
  for (const [p, s] of Object.entries(stock)) {
    const liters = r2(s.inLiters - s.outLiters);
    const baht = r2(s.inBaht - s.outBaht);
    out[p] = {
      inLiters: r2(s.inLiters),
      inBaht: r2(s.inBaht),
      outLiters: r2(s.outLiters),
      outBaht: r2(s.outBaht),
      liters,
      baht,
      avgPrice: liters > 0.5 && baht > 0 ? r2(baht / liters) : s.lastPrice,
    };
  }
  return { ready, stock: out, draws };
}

/** Options for the "เบิกน้ำมันจากแกลลอน" form; plants = the ones this user may write */
export async function loadDrawOptions(
  supabase: SupabaseClient,
  opts: { plants: { id: string; name: string }[]; today: string },
): Promise<DrawOptions> {
  const [machineList, plotRes, st, purposeList] = await Promise.all([
    loadFuelMachines(supabase),
    supabase.from("sub_plots").select("id, plant_id, name").order("name"),
    loadStock(supabase),
    loadFuelPurposes(supabase),
  ]);
  const plots = (plotRes.data ?? []) as { id: string; plant_id: string; name: string }[];
  const plotName = new Map(plots.map((p) => [p.id, p.name]));
  const plantName = new Map(opts.plants.map((p) => [p.id, p.name]));
  return {
    ready: st.ready,
    today: opts.today,
    plants: opts.plants,
    subPlots: plots.filter((s) => plantName.has(s.plant_id)).map((s) => ({ id: s.id, plantId: s.plant_id, name: s.name })),
    machines: machineList.machines.filter((m) => m.active && !isStockType(m.vehicleType)).map((m) => ({ name: m.name, type: m.vehicleType })),
    stock: st.stock,
    purposes: purposeList.list,
    recent: st.draws
      .filter((d) => plantName.has(d.plantId))
      .slice(-15)
      .reverse()
      .map((d) => ({ ...d, plotName: d.subPlotId ? (plotName.get(d.subPlotId) ?? null) : null, plantName: plantName.get(d.plantId) ?? "" })),
  };
}
