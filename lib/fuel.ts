import type { SupabaseClient } from "@supabase/supabase-js";

/** Fuel types offered when the category is fuel (must match expenses_fuel_type_check) */
export const FUEL_TYPES = ["ดีเซล", "เบนซิน 95"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

/** Machines used before the step-19 SQL creates public.fuel_machines */
export const DEFAULT_FUEL_MACHINES = ["แทรคเตอร์พี่จ๋า", "เครื่องตัดหญ้า", "ปั๊มน้ำห้วยแร่", "รถตัด"];

export interface FuelAllocation {
  machine: string;
  amount: number;
}

export interface FuelMachine {
  /** null when the step-19 SQL has not been run yet (built-in list) */
  id: string | null;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface FuelMachineList {
  machines: FuelMachine[];
  /** false = table missing, showing the built-in four */
  managed: boolean;
}

/** Categories that get the fuel section (ค่าน้ำมัน, even if renamed slightly) */
export function isFuelCategory(category: string): boolean {
  return category.includes("น้ำมัน");
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function allocationTotal(list: FuelAllocation[] | null | undefined): number {
  return round2((list ?? []).reduce((s, a) => s + (Number(a.amount) || 0), 0));
}

/** Parse the jsonb column defensively */
export function parseAllocation(raw: unknown): FuelAllocation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => ({ machine: String((x as FuelAllocation)?.machine ?? "").trim(), amount: Number((x as FuelAllocation)?.amount) || 0 }))
    .filter((a) => a.machine && a.amount > 0);
}

export async function loadFuelMachines(supabase: SupabaseClient): Promise<FuelMachineList> {
  const { data, error } = await supabase.from("fuel_machines").select("id, name, sort_order, active").order("sort_order").order("name");
  if (error || !data) {
    return { managed: false, machines: DEFAULT_FUEL_MACHINES.map((name, i) => ({ id: null, name, sortOrder: i + 1, active: true })) };
  }
  return {
    managed: true,
    machines: data.map((m) => ({
      id: m.id as string,
      name: m.name as string,
      sortOrder: Number(m.sort_order) || 0,
      active: m.active !== false,
    })),
  };
}
