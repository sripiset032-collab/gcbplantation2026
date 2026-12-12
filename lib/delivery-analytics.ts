/**
 * Step 28 (Phase 2): ตัวเลขวิเคราะห์ของหน้า /deliveries — คำนวณจากรายการที่โหลดมาแล้ว (ไม่ query ซ้ำ)
 * ทุกวันที่เป็น 'YYYY-MM-DD' ตามเวลาไทย (delivery_date เป็น date อยู่แล้ว)
 */
import type { DeliveriesData, DeliveryItem } from "@/lib/deliveries";

export type SalesTarget = DeliveriesData["salesTargets"][number];

const MONTHS_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** '2026-12' → 'ธ.ค. 69' */
export function monthLabel(ym: string): string {
  const y = Number(ym.slice(0, 4)) + 543;
  return `${MONTHS_TH[Number(ym.slice(5, 7)) - 1]} ${String(y).slice(2)}`;
}

export function daysInMonth(ym: string): number {
  return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
}

export function prevMonth(ym: string): string {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 2, 1));
  return d.toISOString().slice(0, 7);
}

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

export interface MonthProgress {
  month: string;
  targetTons: number;
  targetAmount: number;
  actualTons: number;
  actualAmount: number;
  trips: number;
  remainingTons: number;
  remainingAmount: number;
  /** null = ยังไม่ได้กำหนดเป้า */
  volumePct: number | null;
  revenuePct: number | null;
  /** วันที่เหลือในเดือน (นับวันนี้ด้วย); 0 ถ้าเดือนผ่านไปแล้ว */
  daysLeft: number;
  /** ตัน/วัน ที่ต้องส่งเพื่อให้ถึงเป้า; null ถ้าไม่มีเป้าหรือไม่เหลือวัน */
  requiredPerDay: number | null;
  /** สัดส่วนเวลาที่ผ่านไปของเดือน 0–1 (ใช้เทียบว่าตามแผนไหม) */
  elapsed: number;
  prevTons: number;
  prevAmount: number;
}

export function monthProgress(
  rows: DeliveryItem[],
  targets: SalesTarget[],
  month: string,
  today: string,
  filter: { plantId?: string; product?: string } = {},
): MonthProgress {
  const keep = (plantId: string, product: string) => (!filter.plantId || plantId === filter.plantId) && (!filter.product || product === filter.product);
  const prev = prevMonth(month);
  let actualTons = 0,
    actualAmount = 0,
    trips = 0,
    prevTons = 0,
    prevAmount = 0;
  for (const d of rows) {
    if (!keep(d.plantId, d.product)) continue;
    const ym = d.deliveryDate.slice(0, 7);
    if (ym === month) {
      actualTons += d.netWeightTons;
      actualAmount += d.totalAmount;
      trips++;
    } else if (ym === prev) {
      prevTons += d.netWeightTons;
      prevAmount += d.totalAmount;
    }
  }
  let targetTons = 0,
    targetAmount = 0;
  for (const t of targets) {
    if (t.month !== month || !keep(t.plantId, t.product)) continue;
    targetTons += t.tons;
    targetAmount += t.amount;
  }
  const dim = daysInMonth(month);
  const thisMonth = today.slice(0, 7);
  const daysLeft = month < thisMonth ? 0 : month > thisMonth ? dim : dim - Number(today.slice(8, 10)) + 1;
  const elapsed = (dim - daysLeft) / dim;
  const remainingTons = Math.max(targetTons - actualTons, 0);
  return {
    month,
    targetTons,
    targetAmount,
    actualTons,
    actualAmount,
    trips,
    remainingTons,
    remainingAmount: Math.max(targetAmount - actualAmount, 0),
    volumePct: pct(actualTons, targetTons),
    revenuePct: pct(actualAmount, targetAmount),
    daysLeft,
    requiredPerDay: targetTons > 0 && daysLeft > 0 ? remainingTons / daysLeft : null,
    elapsed,
    prevTons,
    prevAmount,
  };
}

export type Granularity = "day" | "week" | "month";

export interface TrendPoint {
  key: string;
  label: string;
  tons: number;
  amount: number;
  /** เป้าตัน (เฉพาะรายเดือน และเมื่อมีเป้า) */
  targetTons: number | null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** แนวโน้มการส่งมอบ; ช่วงที่ไม่มีการส่งแสดงเป็น 0 เพื่อให้เห็นช่องว่าง */
export function trend(rows: DeliveryItem[], targets: SalesTarget[], g: Granularity, filter: { plantId?: string; product?: string } = {}): TrendPoint[] {
  if (rows.length === 0) return [];
  const keyOf = (date: string) => {
    if (g === "month") return date.slice(0, 7);
    if (g === "day") return date;
    const t = new Date(`${date}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    return isoDay(t);
  };
  const sums = new Map<string, { tons: number; amount: number }>();
  let min = rows[0].deliveryDate,
    max = rows[0].deliveryDate;
  for (const d of rows) {
    const k = keyOf(d.deliveryDate);
    const s = sums.get(k) ?? { tons: 0, amount: 0 };
    s.tons += d.netWeightTons;
    s.amount += d.totalAmount;
    sums.set(k, s);
    if (d.deliveryDate < min) min = d.deliveryDate;
    if (d.deliveryDate > max) max = d.deliveryDate;
  }
  // ไล่ช่วงต่อเนื่อง (จำกัดจำนวนแท่งให้อ่านง่าย)
  const limit = g === "day" ? 62 : g === "week" ? 26 : 24;
  const keys: string[] = [];
  const cur = new Date(`${keyOf(max)}${g === "month" ? "-01" : ""}T00:00:00Z`);
  const stop = keyOf(min);
  while (keys.length < limit) {
    const k = g === "month" ? isoDay(cur).slice(0, 7) : isoDay(cur);
    keys.unshift(k);
    if (k <= stop) break;
    if (g === "month") cur.setUTCMonth(cur.getUTCMonth() - 1);
    else cur.setUTCDate(cur.getUTCDate() - (g === "week" ? 7 : 1));
  }
  const keep = (t: SalesTarget) => (!filter.plantId || t.plantId === filter.plantId) && (!filter.product || t.product === filter.product);
  return keys.map((k) => {
    const s = sums.get(k) ?? { tons: 0, amount: 0 };
    let targetTons: number | null = null;
    if (g === "month") {
      const sum = targets.filter((t) => t.month === k && keep(t)).reduce((a, t) => a + t.tons, 0);
      targetTons = sum > 0 ? sum : null;
    }
    const label = g === "month" ? monthLabel(k) : `${Number(k.slice(8, 10))} ${MONTHS_TH[Number(k.slice(5, 7)) - 1]}`;
    return { key: k, label, tons: s.tons, amount: s.amount, targetTons };
  });
}

export interface GroupRow {
  key: string;
  label: string;
  tons: number;
  amount: number;
  count: number;
  avgPrice: number | null;
  /** สัดส่วนยอดเงิน % */
  share: number;
}

export function groupBy(rows: DeliveryItem[], keyOf: (d: DeliveryItem) => string, labelOf: (d: DeliveryItem) => string): GroupRow[] {
  const map = new Map<string, GroupRow>();
  let total = 0;
  for (const d of rows) {
    const k = keyOf(d);
    const g = map.get(k) ?? { key: k, label: labelOf(d), tons: 0, amount: 0, count: 0, avgPrice: null, share: 0 };
    g.tons += d.netWeightTons;
    g.amount += d.totalAmount;
    g.count++;
    map.set(k, g);
    total += d.totalAmount;
  }
  return [...map.values()]
    .map((g) => ({ ...g, avgPrice: g.tons > 0 ? g.amount / g.tons : null, share: total > 0 ? (g.amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount);
}
