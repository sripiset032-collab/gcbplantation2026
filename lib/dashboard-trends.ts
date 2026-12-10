/**
 * Step 25c — monthly trend (last 6 months) of revenue, cost and tons,
 * plus simple "งานที่ต้องติดตาม" built from real data.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export interface MonthPoint {
  key: string; // YYYY-MM
  label: string; // ธ.ค.
  revenue: number;
  cost: number;
  tons: number;
}

const n = (v: unknown) => {
  const x = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};

function monthKeys(today: string, count: number): string[] {
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  const keys: string[] = [];
  for (let i = 0; i < count; i++) {
    keys.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return keys;
}

export async function loadTrends(
  supabase: SupabaseClient,
  today: string,
  plantId: string | null,
  count = 6,
): Promise<{ months: MonthPoint[]; pendingPo: number }> {
  const keys = monthKeys(today, count);
  const from = `${keys[0]}-01`;
  let dq = supabase.from("deliveries").select("delivery_date, net_weight_tons, total_amount").gte("delivery_date", from).range(0, 49999);
  let eq = supabase.from("expenses").select("expense_date, amount").gte("expense_date", from).range(0, 49999);
  let pq = supabase.from("deliveries").select("id", { count: "exact", head: true }).eq("po_status", "รอหลักฐาน PO");
  if (plantId) {
    dq = dq.eq("plant_id", plantId);
    eq = eq.eq("plant_id", plantId);
    pq = pq.eq("plant_id", plantId);
  }
  const [d, e, p] = await Promise.all([dq, eq, pq]);
  const months: MonthPoint[] = keys.map((key) => ({
    key,
    label: MONTHS_SHORT[Number(key.slice(5, 7)) - 1],
    revenue: 0,
    cost: 0,
    tons: 0,
  }));
  const byKey = new Map(months.map((m) => [m.key, m]));
  for (const r of d.data ?? []) {
    const m = byKey.get(String(r.delivery_date).slice(0, 7));
    if (m) {
      m.revenue += n(r.total_amount);
      m.tons += n(r.net_weight_tons);
    }
  }
  for (const r of e.data ?? []) {
    const m = byKey.get(String(r.expense_date).slice(0, 7));
    if (m) m.cost += n(r.amount);
  }
  return { months, pendingPo: p.error ? 0 : p.count ?? 0 };
}

/** % change, null when the base is 0 */
export function change(now: number, before: number): number | null {
  if (!before) return null;
  return ((now - before) / Math.abs(before)) * 100;
}
