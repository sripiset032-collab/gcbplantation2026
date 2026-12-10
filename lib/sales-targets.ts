/**
 * Step 25b — monthly sales targets by source (Plant) × product vs actual deliveries.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRODUCTS } from "@/lib/constants";
import type { Plant } from "@/lib/types";

export interface TargetRow {
  month: string; // YYYY-MM-01
  plant_id: string;
  product: string;
  target_tons: number;
  price_per_ton: number;
  target_amount: number;
}

export interface Cell {
  targetTons: number;
  targetAmount: number;
  actualTons: number;
  actualAmount: number;
}

export interface TargetsData {
  year: number;
  /** false when the SQL of step 25b has not been run */
  tableReady: boolean;
  sources: { id: string; code: string; label: string }[];
  products: string[];
  /** months[0..11] → plantId → product → cell */
  grid: Record<string, Record<string, Cell>>[];
  targets: TargetRow[];
}

const n = (v: unknown) => {
  const x = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};

export const blankCell = (): Cell => ({ targetTons: 0, targetAmount: 0, actualTons: 0, actualAmount: 0 });

export function addCell(a: Cell, b: Cell): Cell {
  return {
    targetTons: a.targetTons + b.targetTons,
    targetAmount: a.targetAmount + b.targetAmount,
    actualTons: a.actualTons + b.actualTons,
    actualAmount: a.actualAmount + b.actualAmount,
  };
}

export const monthKey = (year: number, m: number) => `${year}-${String(m + 1).padStart(2, "0")}-01`;

export function sourceLabel(p: Plant): string {
  return p.source || p.name;
}

/** Sum the grid under optional filters. month = null → whole year. */
export function pick(
  data: TargetsData,
  opts: { month?: number | null; plantId?: string | null; product?: string | null },
): Cell {
  let acc = blankCell();
  data.grid.forEach((byPlant, m) => {
    if (opts.month != null && opts.month !== m) return;
    for (const [plantId, byProduct] of Object.entries(byPlant)) {
      if (opts.plantId && opts.plantId !== plantId) continue;
      for (const [product, cell] of Object.entries(byProduct)) {
        if (opts.product && opts.product !== product) continue;
        acc = addCell(acc, cell);
      }
    }
  });
  return acc;
}

export async function loadTargets(supabase: SupabaseClient, plants: Plant[], year: number): Promise<TargetsData> {
  const from = `${year}-01-01`;
  const to = `${year + 1}-01-01`;
  const [targetRes, delivRes] = await Promise.all([
    supabase
      .from("sales_targets")
      .select("month, plant_id, product, target_tons, price_per_ton, target_amount")
      .gte("month", from)
      .lt("month", to),
    supabase
      .from("deliveries")
      .select("delivery_date, plant_id, product, net_weight_tons, total_amount")
      .gte("delivery_date", from)
      .lt("delivery_date", to)
      .range(0, 49999),
  ]);
  if (delivRes.error) throw new Error(`โหลดยอดขายไม่สำเร็จ: ${delivRes.error.message}`);

  const tableReady = !targetRes.error;
  const targets: TargetRow[] = (tableReady ? targetRes.data ?? [] : []).map((r) => ({
    month: String(r.month).slice(0, 10),
    plant_id: r.plant_id as string,
    product: r.product as string,
    target_tons: n(r.target_tons),
    price_per_ton: n(r.price_per_ton),
    target_amount: n(r.target_amount),
  }));

  const grid: Record<string, Record<string, Cell>>[] = Array.from({ length: 12 }, () => ({}));
  const cell = (m: number, plantId: string, product: string) => {
    const byPlant = (grid[m][plantId] ??= {});
    return (byPlant[product] ??= blankCell());
  };

  for (const t of targets) {
    const m = Number(t.month.slice(5, 7)) - 1;
    const c = cell(m, t.plant_id, t.product);
    c.targetTons += t.target_tons;
    c.targetAmount += t.target_amount;
  }
  for (const d of delivRes.data ?? []) {
    const m = Number(String(d.delivery_date).slice(5, 7)) - 1;
    const c = cell(m, d.plant_id as string, (d.product as string) || "หญ้าสดสับ");
    c.actualTons += n(d.net_weight_tons);
    c.actualAmount += n(d.total_amount);
  }

  return {
    year,
    tableReady,
    sources: plants.map((p) => ({ id: p.id, code: p.code, label: sourceLabel(p) })),
    products: [...PRODUCTS],
    grid,
    targets,
  };
}

/** Only accounts listed in sales_target_editors may change the plan (step 25b: คุณศุมิตรา). */
export async function canEditTargets(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("can_edit_sales_targets");
  return !error && data === true;
}

export interface ProductCompareRow {
  product: string;
  targetTons: number;
  actualTons: number;
  targetAmount: number;
  actualAmount: number;
  /** month's expenses shared by tons sold */
  cost: number;
  /** plan price (target amount ÷ target tons) */
  targetPrice: number | null;
  /** actual average selling price */
  avgPrice: number | null;
}

export interface MonthCompare {
  month: string; // YYYY-MM-01
  hasTargets: boolean;
  rows: ProductCompareRow[];
  total: ProductCompareRow;
  /** expenses of the month (all categories) */
  monthCost: number;
}

/** Step 25b — this month: plan vs actual per product (ตัน · รายได้ · ต้นทุน · ราคาเฉลี่ย). */
export async function loadMonthCompare(
  supabase: SupabaseClient,
  today: string,
  plantId: string | null,
): Promise<MonthCompare> {
  const month = `${today.slice(0, 7)}-01`;
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  let tq = supabase.from("sales_targets").select("product, target_tons, target_amount").eq("month", month);
  let dq = supabase
    .from("deliveries")
    .select("product, net_weight_tons, total_amount")
    .gte("delivery_date", month)
    .lt("delivery_date", next)
    .range(0, 19999);
  let eq = supabase.from("expenses").select("amount").gte("expense_date", month).lt("expense_date", next).range(0, 49999);
  if (plantId) {
    tq = tq.eq("plant_id", plantId);
    dq = dq.eq("plant_id", plantId);
    eq = eq.eq("plant_id", plantId);
  }
  const [t, d, e] = await Promise.all([tq, dq, eq]);
  const targets = t.error ? [] : t.data ?? [];
  const monthCost = (e.data ?? []).reduce((a, r) => a + n(r.amount), 0);

  const rows: ProductCompareRow[] = PRODUCTS.map((product) => {
    const ts = targets.filter((r) => r.product === product);
    const ds = (d.data ?? []).filter((r) => ((r.product as string) || "หญ้าสดสับ") === product);
    const targetTons = ts.reduce((a, r) => a + n(r.target_tons), 0);
    const targetAmount = ts.reduce((a, r) => a + n(r.target_amount), 0);
    const actualTons = ds.reduce((a, r) => a + n(r.net_weight_tons), 0);
    const actualAmount = ds.reduce((a, r) => a + n(r.total_amount), 0);
    return {
      product,
      targetTons,
      actualTons,
      targetAmount,
      actualAmount,
      cost: 0,
      targetPrice: targetTons > 0 ? targetAmount / targetTons : null,
      avgPrice: actualTons > 0 ? actualAmount / actualTons : null,
    };
  });
  const tonsSold = rows.reduce((a, r) => a + r.actualTons, 0);
  for (const r of rows) r.cost = tonsSold > 0 ? (monthCost * r.actualTons) / tonsSold : 0;

  const sumOf = (k: "targetTons" | "actualTons" | "targetAmount" | "actualAmount") => rows.reduce((a, r) => a + r[k], 0);
  const total: ProductCompareRow = {
    product: "รวม",
    targetTons: sumOf("targetTons"),
    actualTons: sumOf("actualTons"),
    targetAmount: sumOf("targetAmount"),
    actualAmount: sumOf("actualAmount"),
    cost: monthCost,
    targetPrice: null,
    avgPrice: null,
  };
  total.targetPrice = total.targetTons > 0 ? total.targetAmount / total.targetTons : null;
  total.avgPrice = total.actualTons > 0 ? total.actualAmount / total.actualTons : null;

  return { month, hasTargets: targets.length > 0, rows: rows.filter((r) => r.targetTons > 0 || r.actualTons > 0), total, monthCost };
}
