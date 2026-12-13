import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Step 35: cost of calendar work, taken from what is already recorded (no double entry):
 * - bills from "บันทึกค่าใช้จ่าย" linked to the report's activity (activity_expense_links, step 29b)
 * - fuel drawn from the gallon stock for that plot on that day (fuel_draws, step 30b)
 */

export interface CostBill {
  id: string;
  date: string;
  plantId: string;
  category: string;
  amount: number;
  subPlotId: string | null;
  note: string;
  /** linked to another activity already (1 bill = 1 activity) */
  linkedGroup: string | null;
}

export interface CostDraw {
  date: string;
  subPlotId: string;
  machine: string;
  purpose: string | null;
  liters: number;
  baht: number;
}

export interface GroupCost {
  bills: number;
  amount: number;
  categories: string[];
}

const n = (v: unknown) => Number(v) || 0;

function shift(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Bills of these plants within ±days of the work date, plus fuel drawn for the plots that day. */
export async function loadCostOptions(
  supabase: SupabaseClient,
  opts: { plantIds: string[]; subPlotIds: string[]; date: string; days?: number },
): Promise<{ ok: boolean; linksReady: boolean; bills: CostBill[]; draws: CostDraw[] }> {
  if (!opts.plantIds.length) return { ok: true, linksReady: true, bills: [], draws: [] };
  const days = opts.days ?? 30;
  const [expRes, drawRes] = await Promise.all([
    supabase
      .from("expenses")
      .select("*")
      .in("plant_id", opts.plantIds)
      .gte("expense_date", shift(opts.date, -days))
      .lte("expense_date", shift(opts.date, days))
      .order("expense_date", { ascending: false })
      .limit(400),
    opts.subPlotIds.length
      ? supabase.from("fuel_draws").select("*").in("sub_plot_id", opts.subPlotIds).eq("draw_date", opts.date)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (expRes.error) return { ok: false, linksReady: false, bills: [], draws: [] };
  const rows = ((expRes.data ?? []) as Record<string, unknown>[]).filter((r) => !r.delivery_id);
  const ids = rows.map((r) => String(r.id));
  const linkRes = ids.length
    ? await supabase.from("activity_expense_links").select("expense_id, activity_group_id").in("expense_id", ids)
    : { data: [], error: null };
  const links = new Map<string, string>();
  for (const l of (linkRes.data ?? []) as { expense_id: string; activity_group_id: string }[]) links.set(l.expense_id, l.activity_group_id);
  return {
    ok: true,
    linksReady: !linkRes.error,
    bills: rows.map((r) => ({
      id: String(r.id),
      date: String(r.expense_date ?? "").slice(0, 10),
      plantId: String(r.plant_id),
      category: String(r.category ?? ""),
      amount: n(r.amount),
      subPlotId: (r.sub_plot_id as string | null) ?? null,
      note: String(r.description ?? "").slice(0, 80),
      linkedGroup: links.get(String(r.id)) ?? null,
    })),
    draws: drawRes.error ? [] : ((drawRes.data ?? []) as Record<string, unknown>[]).map(toDraw),
  };
}

function toDraw(d: Record<string, unknown>): CostDraw {
  return {
    date: String(d.draw_date).slice(0, 10),
    subPlotId: String(d.sub_plot_id),
    machine: String(d.machine ?? ""),
    purpose: (d.purpose as string | null) ?? null,
    liters: n(d.liters),
    baht: n(d.baht),
  };
}

/** Linked bills per activity group (sum of bill amounts). */
export async function loadGroupCosts(supabase: SupabaseClient, groupIds: string[]): Promise<Map<string, GroupCost>> {
  const out = new Map<string, GroupCost>();
  const ids = [...new Set(groupIds.filter(Boolean))];
  if (!ids.length) return out;
  const { data, error } = await supabase.from("activity_expense_links").select("expense_id, activity_group_id").in("activity_group_id", ids);
  if (error || !data?.length) return out;
  const links = data as { expense_id: string; activity_group_id: string }[];
  const { data: exp } = await supabase.from("expenses").select("id, amount, category").in("id", links.map((l) => l.expense_id));
  const byId = new Map(((exp ?? []) as { id: string; amount: unknown; category: string }[]).map((e) => [e.id, e]));
  for (const l of links) {
    const e = byId.get(l.expense_id);
    if (!e) continue;
    const g = out.get(l.activity_group_id) ?? { bills: 0, amount: 0, categories: [] };
    g.bills++;
    g.amount += n(e.amount);
    if (!g.categories.includes(e.category)) g.categories.push(e.category);
    out.set(l.activity_group_id, g);
  }
  return out;
}

/** Fuel drawn from stock per "subPlotId|date". */
export async function loadDrawCosts(
  supabase: SupabaseClient,
  pairs: { subPlotId: string; date: string }[],
): Promise<Map<string, { liters: number; baht: number }>> {
  const out = new Map<string, { liters: number; baht: number }>();
  if (!pairs.length) return out;
  const want = new Set(pairs.map((p) => `${p.subPlotId}|${p.date}`));
  const dates = pairs.map((p) => p.date).sort();
  const { data, error } = await supabase
    .from("fuel_draws")
    .select("*")
    .in("sub_plot_id", [...new Set(pairs.map((p) => p.subPlotId))])
    .gte("draw_date", dates[0])
    .lte("draw_date", dates[dates.length - 1]);
  if (error) return out;
  for (const d of ((data ?? []) as Record<string, unknown>[]).map(toDraw)) {
    const k = `${d.subPlotId}|${d.date}`;
    if (!want.has(k)) continue;
    const c = out.get(k) ?? { liters: 0, baht: 0 };
    c.liters += d.liters;
    c.baht += d.baht;
    out.set(k, c);
  }
  return out;
}

export const baht = (v: number) => `฿${Math.round(v).toLocaleString("th-TH")}`;
