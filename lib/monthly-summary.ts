/**
 * Step 56: สรุปรายได้ / ค่าใช้จ่ายรายเดือน แยก Plant (ให้ฝ่ายบัญชีปิดยอด)
 * One data source for the page /monthly-report, the email and its PDF + CSV attachments.
 * Revenue = deliveries by delivery_date, cost = expenses by expense_date (same rule as the dashboard).
 * Nothing here changes data; "ต้องตรวจ" only counts rows the accountant may want to check.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePlotSplit } from "@/lib/expense-split";

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface MonthCategory {
  category: string;
  amount: number;
  count: number;
}

export interface MonthDeliveryRow {
  date: string;
  dn: string;
  customer: string;
  product: string;
  tons: number;
  price: number;
  amount: number;
  poStatus: string;
  poNumber: string;
}

export interface MonthExpenseRow {
  date: string;
  category: string;
  description: string;
  plot: string;
  amount: number;
  verified: boolean;
  receipt: boolean;
}

export interface MonthPlant {
  plantId: string;
  code: string;
  name: string;
  revenue: number;
  tons: number;
  trips: number;
  /** by product */
  products: { product: string; tons: number; revenue: number }[];
  expense: number;
  /** cost on sub plots (incl. split bills) */
  plotCost: number;
  /** ส่วนกลาง Plant (no sub plot) */
  centralCost: number;
  categories: MonthCategory[];
  profit: number;
  costPerTon: number | null;
  prevRevenue: number;
  prevExpense: number;
  deliveries: MonthDeliveryRow[];
  expenses: MonthExpenseRow[];
  /** to check before closing */
  unverified: number;
  noReceipt: number;
  notBilled: number;
  notBilledAmount: number;
}

export interface MonthSummary {
  month: string; // YYYY-MM
  from: string;
  to: string;
  prevMonth: string;
  plants: MonthPlant[];
  total: Omit<MonthPlant, "plantId" | "code" | "name" | "deliveries" | "expenses">;
  empty: boolean;
}

const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);
const lastDay = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
};
export const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

async function all<T>(build: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error } = await build(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

type DRow = {
  delivery_date: string; plant_id: string; dn_number: string | null; customer_name: string | null; product: string | null;
  net_weight_tons: unknown; price_per_ton: unknown; total_amount: unknown; po_status: string | null; po_number: string | null;
};
type ERow = {
  expense_date: string; plant_id: string; sub_plot_id: string | null; plot_split: unknown; category: string | null;
  description: string | null; amount: unknown; verified: boolean | null; receipt_url: string | null;
};

export async function loadMonthSummary(db: SupabaseClient, month: string): Promise<MonthSummary> {
  const prevMonth = shiftMonth(month, -1);
  const from = `${month}-01`;
  const to = lastDay(month);
  const prevFrom = `${prevMonth}-01`;
  const [plantsRes, subRes, ds, es] = await Promise.all([
    db.from("plants").select("id, code, name").order("code"),
    db.from("sub_plots").select("id, name").range(0, 9999),
    all<DRow>((a, b) =>
      db
        .from("deliveries")
        .select("delivery_date, plant_id, dn_number, customer_name, product, net_weight_tons, price_per_ton, total_amount, po_status, po_number")
        .gte("delivery_date", prevFrom)
        .lte("delivery_date", to)
        .order("delivery_date")
        .order("dn_number")
        .range(a, b),
    ),
    all<ERow>((a, b) =>
      db
        .from("expenses")
        .select("expense_date, plant_id, sub_plot_id, plot_split, category, description, amount, verified, receipt_url")
        .gte("expense_date", prevFrom)
        .lte("expense_date", to)
        .order("expense_date")
        .order("id")
        .range(a, b),
    ),
  ]);
  if (plantsRes.error) throw new Error(plantsRes.error.message);
  const subName = new Map(((subRes.data ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));

  const byPlant = new Map<string, MonthPlant>();
  const blank = (id: string, code: string, name: string): MonthPlant => ({
    plantId: id, code, name, revenue: 0, tons: 0, trips: 0, products: [], expense: 0, plotCost: 0, centralCost: 0, categories: [],
    profit: 0, costPerTon: null, prevRevenue: 0, prevExpense: 0, deliveries: [], expenses: [], unverified: 0, noReceipt: 0, notBilled: 0, notBilledAmount: 0,
  });
  for (const p of (plantsRes.data ?? []) as { id: string; code: string; name: string }[]) byPlant.set(p.id, blank(p.id, p.code, p.name));
  const get = (id: string) => {
    if (!byPlant.has(id)) byPlant.set(id, blank(id, "?", "ไม่ระบุ Plant"));
    return byPlant.get(id)!;
  };

  for (const d of ds) {
    const p = get(d.plant_id);
    const amount = n(d.total_amount);
    if (d.delivery_date < from) {
      p.prevRevenue += amount;
      continue;
    }
    const t = n(d.net_weight_tons);
    p.revenue += amount;
    p.tons += t;
    p.trips += 1;
    const product = d.product || "อื่น ๆ";
    const pr = p.products.find((x) => x.product === product) ?? (p.products.push({ product, tons: 0, revenue: 0 }), p.products[p.products.length - 1]);
    pr.tons += t;
    pr.revenue += amount;
    const po = d.po_status ?? "";
    if (po !== "วางบิลแล้ว") {
      p.notBilled += 1;
      p.notBilledAmount += amount;
    }
    p.deliveries.push({
      date: d.delivery_date, dn: d.dn_number ?? "", customer: d.customer_name ?? "", product, tons: t, price: n(d.price_per_ton), amount, poStatus: po, poNumber: d.po_number ?? "",
    });
  }

  for (const e of es) {
    const p = get(e.plant_id);
    const amount = n(e.amount);
    if (e.expense_date < from) {
      p.prevExpense += amount;
      continue;
    }
    p.expense += amount;
    const split = parsePlotSplit(e.plot_split);
    if (e.sub_plot_id || split) p.plotCost += amount;
    else p.centralCost += amount;
    const category = e.category || "อื่น ๆ";
    const c = p.categories.find((x) => x.category === category) ?? (p.categories.push({ category, amount: 0, count: 0 }), p.categories[p.categories.length - 1]);
    c.amount += amount;
    c.count += 1;
    if (e.verified === false) p.unverified += 1;
    if (!e.receipt_url) p.noReceipt += 1;
    const plot = split
      ? `แบ่งหลายแปลง (${split.plots.length})`
      : e.sub_plot_id
        ? subName.get(e.sub_plot_id) ?? "แปลงย่อย"
        : "ส่วนกลาง Plant";
    p.expenses.push({ date: e.expense_date, category, description: e.description ?? "", plot, amount, verified: e.verified !== false, receipt: !!e.receipt_url });
  }

  const plants = [...byPlant.values()].filter((p) => p.code !== "?" || p.revenue || p.expense);
  for (const p of plants) {
    p.categories.sort((a, b) => b.amount - a.amount);
    p.products.sort((a, b) => b.revenue - a.revenue);
    p.profit = p.revenue - p.expense;
    p.costPerTon = p.tons > 0 ? p.expense / p.tons : null;
  }

  const sum = (f: (p: MonthPlant) => number) => plants.reduce((s, p) => s + f(p), 0);
  const cats = new Map<string, MonthCategory>();
  const prods = new Map<string, { product: string; tons: number; revenue: number }>();
  for (const p of plants) {
    for (const c of p.categories) {
      const x = cats.get(c.category) ?? { category: c.category, amount: 0, count: 0 };
      x.amount += c.amount;
      x.count += c.count;
      cats.set(c.category, x);
    }
    for (const r of p.products) {
      const x = prods.get(r.product) ?? { product: r.product, tons: 0, revenue: 0 };
      x.tons += r.tons;
      x.revenue += r.revenue;
      prods.set(r.product, x);
    }
  }
  const revenue = sum((p) => p.revenue);
  const expense = sum((p) => p.expense);
  const tons = sum((p) => p.tons);
  const total: MonthSummary["total"] = {
    revenue, tons, trips: sum((p) => p.trips), products: [...prods.values()].sort((a, b) => b.revenue - a.revenue),
    expense, plotCost: sum((p) => p.plotCost), centralCost: sum((p) => p.centralCost), categories: [...cats.values()].sort((a, b) => b.amount - a.amount),
    profit: revenue - expense, costPerTon: tons > 0 ? expense / tons : null, prevRevenue: sum((p) => p.prevRevenue), prevExpense: sum((p) => p.prevExpense),
    unverified: sum((p) => p.unverified), noReceipt: sum((p) => p.noReceipt), notBilled: sum((p) => p.notBilled), notBilledAmount: sum((p) => p.notBilledAmount),
  };
  return { month, from, to, prevMonth, plants, total, empty: !total.trips && !plants.some((p) => p.expenses.length) };
}
