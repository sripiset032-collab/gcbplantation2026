/**
 * Step 31: logic ของหน้า "Expense Management" (/expenses)
 * — สถานะบิล ตัวกรอง สรุป KPI กราฟ และ CSV · คำนวณจากรายการจริงที่โหลดมาเท่านั้น
 */
import { COST_KIND_LABEL, costKindOf, type CostKind } from "@/lib/cost-kind";
import type { ExpenseItem } from "@/lib/expenses";

export type BillStatus = "pending" | "verified" | "auto";
export type StatusTab = "all" | "pending" | "verified" | "auto" | "nodoc" | "check";
export type DatePreset = "today" | "month" | "lastMonth" | "ytd" | "all" | "custom";
export type Dimension = "all" | "overhead" | "plot";

/** สถานะตามข้อมูลในฐานข้อมูล: แถวที่มี delivery_id = อัตโนมัติจากการขาย, ที่เหลือดูช่อง verified */
export function billStatus(e: ExpenseItem): BillStatus {
  if (e.deliveryId) return "auto";
  return e.verified ? "verified" : "pending";
}

/** ไม่มีเอกสาร = รายการที่คนบันทึกเอง แต่ไม่ได้แนบใบเสร็จ (รายการอัตโนมัติไม่ต้องมีใบเสร็จ) */
export const missingReceipt = (e: ExpenseItem) => !e.deliveryId && !e.receiptUrl;

export const isOverhead = (e: ExpenseItem) => e.subPlotId === null && !e.plotSplit;

const PENDING_DAYS = 7;

/** เหตุผลที่ "ต้องตรวจสอบ" (ว่าง = ปกติ) */
export function checkReasons(e: ExpenseItem, today: string): string[] {
  if (e.deliveryId) return [];
  const out: string[] = [];
  if (e.verified && !e.receiptUrl) out.push("ยืนยันแล้วแต่ไม่มีใบเสร็จ");
  if (!e.verified && daysDiff(e.expenseDate, today) > PENDING_DAYS) out.push(`รอยืนยันเกิน ${PENDING_DAYS} วัน`);
  if (e.fuelType && e.fuelAllocation.length === 0) out.push("ค่าน้ำมันยังไม่ระบุว่าใช้กับรถคันไหน");
  if (!e.description.trim()) out.push("ไม่มีรายละเอียด");
  return out;
}

function daysDiff(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function presetRange(preset: DatePreset, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "month":
      return { from: iso(y, m, 1), to: iso(y, m, lastDay(y, m)) };
    case "lastMonth": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return { from: iso(py, pm, 1), to: iso(py, pm, lastDay(py, pm)) };
    }
    case "ytd":
      return { from: iso(y, 1, 1), to: today };
    default:
      return { from: "", to: "" };
  }
}

export interface ExpenseFilters {
  from: string;
  to: string;
  subPlot: string; // "" | OVERHEAD | id
  category: string;
  dimension: Dimension;
  kpi: "" | BillStatus;
  tab: StatusTab;
  search: string;
  stage: string;
  receipt: "" | "has" | "none";
  minAmount: string;
  maxAmount: string;
  creator: string;
  plantId: string; // กดแท่ง Plant ในกราฟ
  /** Step 69: ลงทุนเพาะปลูก / งานซ่อม / ดำเนินงาน */
  costKind: "" | CostKind;
}

export const EMPTY_FILTERS: ExpenseFilters = {
  from: "",
  to: "",
  subPlot: "",
  category: "",
  dimension: "all",
  kpi: "",
  tab: "all",
  search: "",
  stage: "",
  receipt: "",
  minAmount: "",
  maxAmount: "",
  creator: "",
  plantId: "",
  costKind: "",
};

export const OVERHEAD_KEY = "__overhead__";

/** ตัวกรองระดับบน (วันที่/แปลง/หมวด/ค้นหา/ตัวกรองขั้นสูง) — ใช้กับ KPI กราฟ และตาราง */
export function matchBase(e: ExpenseItem, f: ExpenseFilters, docNo: (e: ExpenseItem) => string, opts: { skipDate?: boolean } = {}) {
  if (!opts.skipDate) {
    if (f.from && e.expenseDate < f.from) return false;
    if (f.to && e.expenseDate > f.to) return false;
  }
  if (f.subPlot) {
    if (f.subPlot === OVERHEAD_KEY) {
      if (!isOverhead(e)) return false;
    } else if (e.subPlotId !== f.subPlot && !e.plotSplit?.plots.some((p) => p.subPlotId === f.subPlot)) return false;
  }
  if (f.plantId && e.plantId !== f.plantId) return false;
  if (f.category && e.category !== f.category) return false;
  if (f.stage && (e.stageName ?? "") !== f.stage) return false;
  if (f.receipt === "has" && !e.receiptUrl) return false;
  if (f.receipt === "none" && e.receiptUrl) return false;
  const min = f.minAmount ? Number(f.minAmount) : NaN;
  const max = f.maxAmount ? Number(f.maxAmount) : NaN;
  if (Number.isFinite(min) && e.amount < min) return false;
  if (Number.isFinite(max) && e.amount > max) return false;
  if (f.creator && (e.deliveryId ? "ระบบ (จากการขาย)" : (e.creatorName ?? "ไม่ระบุ")) !== f.creator) return false;
  const q = f.search.trim().toLowerCase();
  if (q) {
    const hay = [
      e.description,
      e.category,
      e.plantName,
      e.subPlotName ?? "ส่วนกลาง",
      e.creatorName ?? "",
      e.stageName ?? "",
      docNo(e),
      e.fuelType ?? "",
      ...e.fuelAllocation.map((a) => `${a.machine} ${a.purpose ?? ""} ${a.note ?? ""}`),
      ...(e.plotSplit?.plots.map((p) => p.name) ?? []),
    ]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

/** ประเภทต้นทุนของบิล · ค่าหญ้าอัตโนมัติจากการขายเป็นค่าดำเนินงานเสมอ */
export const expenseKind = (e: ExpenseItem): CostKind => (e.deliveryId ? "operating" : costKindOf(e.stageName));

/** KPI ที่กดเลือก + มิติ ส่วนกลาง/แปลงย่อย */
export function matchKpi(e: ExpenseItem, f: ExpenseFilters) {
  if (f.kpi && billStatus(e) !== f.kpi) return false;
  if (f.dimension === "overhead" && !isOverhead(e)) return false;
  if (f.dimension === "plot" && isOverhead(e)) return false;
  if (f.costKind && expenseKind(e) !== f.costKind) return false;
  return true;
}

export function matchTab(e: ExpenseItem, tab: StatusTab, today: string) {
  switch (tab) {
    case "pending":
    case "verified":
    case "auto":
      return billStatus(e) === tab;
    case "nodoc":
      return missingReceipt(e);
    case "check":
      return checkReasons(e, today).length > 0;
    default:
      return true;
  }
}

const sum = (list: ExpenseItem[]) => Math.round(list.reduce((s, e) => s + e.amount, 0) * 100) / 100;

export interface KpiSummary {
  total: number;
  count: number;
  pending: number;
  pendingCount: number;
  verified: number;
  verifiedCount: number;
  auto: number;
  autoCount: number;
  overhead: number;
  overheadCount: number;
  plot: number;
  plotCount: number;
}

export function kpiSummary(list: ExpenseItem[]): KpiSummary {
  const by = (s: BillStatus) => list.filter((e) => billStatus(e) === s);
  const pending = by("pending");
  const verified = by("verified");
  const auto = by("auto");
  const overhead = list.filter(isOverhead);
  const plot = list.filter((e) => !isOverhead(e));
  return {
    total: sum(list),
    count: list.length,
    pending: sum(pending),
    pendingCount: pending.length,
    verified: sum(verified),
    verifiedCount: verified.length,
    auto: sum(auto),
    autoCount: auto.length,
    overhead: sum(overhead),
    overheadCount: overhead.length,
    plot: sum(plot),
    plotCount: plot.length,
  };
}

export interface CategorySlice {
  name: string;
  amount: number;
  /** หมวดจริงทั้งหมดที่รวมอยู่ (อื่นๆ มีหลายหมวด) */
  members: string[];
}

export function categorySlices(list: ExpenseItem[], max = 7): CategorySlice[] {
  const map = new Map<string, number>();
  for (const e of list) map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]).map(([name, amount]) => ({ name, amount, members: [name] }));
  if (sorted.length <= max) return sorted;
  const head = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1);
  return [...head, { name: "อื่นๆ", amount: rest.reduce((s, r) => s + r.amount, 0), members: rest.map((r) => r.name) }];
}

export interface PlantBar {
  plantId: string;
  name: string;
  total: number;
  plot: number;
  overhead: number;
}

export function plantBars(list: ExpenseItem[]): PlantBar[] {
  const map = new Map<string, PlantBar>();
  for (const e of list) {
    const b = map.get(e.plantId) ?? { plantId: e.plantId, name: e.plantName || "ไม่ระบุ", total: 0, plot: 0, overhead: 0 };
    b.total += e.amount;
    if (isOverhead(e)) b.overhead += e.amount;
    else b.plot += e.amount;
    map.set(e.plantId, b);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface MonthPoint {
  key: string; // YYYY-MM
  label: string;
  amount: number;
  partial: boolean;
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return `${TH_MONTHS[m - 1]} ${String((y + 543) % 100).padStart(2, "0")}`;
}

/** ยอดรายเดือนย้อนหลัง n เดือน นับถึงเดือนปัจจุบัน (เดือนปัจจุบัน = ยังไม่ครบเดือน) */
export function monthlyTrend(list: ExpenseItem[], months: number, today: string): MonthPoint[] {
  const [y, m] = today.split("-").map(Number);
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
  }
  const map = new Map(keys.map((k) => [k, 0]));
  for (const e of list) {
    const k = e.expenseDate.slice(0, 7);
    if (map.has(k)) map.set(k, (map.get(k) ?? 0) + e.amount);
  }
  const current = `${y}-${pad(m)}`;
  return keys.map((k) => ({ key: k, label: monthLabel(k), amount: Math.round((map.get(k) ?? 0) * 100) / 100, partial: k === current }));
}

// ---------- CSV (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยน) ----------

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

export const STATUS_LABEL: Record<BillStatus, string> = {
  pending: "รอยืนยัน",
  verified: "ยืนยันแล้ว",
  auto: "อัตโนมัติจากการขาย",
};

export function expensesCsv(rows: ExpenseItem[], docNo: (e: ExpenseItem) => string, today: string): string {
  const head = [
    "วันที่", "เลขที่เอกสาร", "Plant", "แปลง", "หมวดค่าใช้จ่าย", "รายละเอียด", "ประเภทต้นทุน", "ขั้นตอน/กิจกรรม",
    "จำนวนเงิน (บาท)", "VAT", "รวมสุทธิ (บาท)", "สถานะ", "มีใบเสร็จ", "ต้องตรวจสอบ",
    "ชนิดน้ำมัน", "ราคา/ลิตร", "ลิตร (ประมาณ)", "แบ่งให้รถ/เครื่องจักร",
    "ผู้บันทึก", "วันที่บันทึก", "ผู้ยืนยัน", "วันที่ยืนยัน",
  ];
  const lines = rows.map((e) => {
    const liters = e.fuelPricePerLiter ? e.amount / e.fuelPricePerLiter : null;
    return [
      e.expenseDate,
      docNo(e),
      e.plantName,
      e.plotSplit ? e.plotSplit.plots.map((p) => `${p.name} (${n2(p.amount)})`).join(", ") : (e.subPlotName ?? "ส่วนกลาง Plant"),
      e.category,
      e.description,
      COST_KIND_LABEL[expenseKind(e)],
      e.stageName ?? "",
      n2(e.amount),
      "ไม่ระบุ",
      n2(e.amount),
      STATUS_LABEL[billStatus(e)],
      e.deliveryId ? "-" : e.receiptUrl ? "มี" : "ไม่มี",
      checkReasons(e, today).join(" / "),
      e.fuelType ?? "",
      e.fuelPricePerLiter ? n2(e.fuelPricePerLiter) : "",
      liters ? liters.toFixed(1) : "",
      e.fuelAllocation.map((a) => `${a.machine}${a.purpose ? `/${a.purpose}` : ""} ${n2(a.amount)}`).join(", "),
      e.deliveryId ? "ระบบ (จากการขาย)" : (e.creatorName ?? ""),
      e.createdAt.slice(0, 10),
      e.verifiedByName ?? "",
      e.verifiedAt ? e.verifiedAt.slice(0, 10) : "",
    ]
      .map(esc)
      .join(",");
  });
  return [head.map(esc).join(","), ...lines].join("\r\n");
}
