/**
 * Step 28: สถานะการชำระเงิน + ช่วงวันที่ของหน้า /deliveries
 *
 * สถานะชำระเงินคำนวณจากช่องที่มีอยู่แล้วในตาราง deliveries
 * (payment_slip_url, payment_paid_at, payment_amount, payment_due_date) — ไม่มีคอลัมน์ใหม่
 * กติกา "ชำระแล้ว" เดิม = มีสลิปหรือวันเวลาโอน (เหมือนป้าย "ชำระแล้ว" เดิม)
 */
import type { DeliveryItem } from "@/lib/deliveries";

export const PAYMENT_STATUSES = ["รอชำระเงิน", "ชำระบางส่วน", "ชำระแล้ว", "เกินกำหนดชำระ"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** ยอดที่ได้รับแล้ว (บาท): ใช้จำนวนเงินที่บันทึกไว้ ถ้าไม่ได้กรอกแต่มีหลักฐานโอน ถือว่าเต็มจำนวน */
export function paidAmountOf(d: DeliveryItem): number {
  const hasProof = Boolean(d.paymentSlipUrl || d.paymentPaidAt);
  if (d.paymentAmount !== null && d.paymentAmount > 0) return Math.min(d.paymentAmount, d.totalAmount);
  return hasProof ? d.totalAmount : 0;
}

export function paymentStatusOf(d: DeliveryItem, today: string): PaymentStatus {
  const paid = paidAmountOf(d);
  if (paid > 0 && paid >= d.totalAmount - 0.005) return "ชำระแล้ว";
  if (paid > 0) return "ชำระบางส่วน";
  if (d.paymentDueDate && d.paymentDueDate < today) return "เกินกำหนดชำระ";
  return "รอชำระเงิน";
}

export const DATE_PRESETS = [
  { key: "", label: "ทั้งหมด" },
  { key: "today", label: "วันนี้" },
  { key: "week", label: "สัปดาห์นี้" },
  { key: "month", label: "เดือนนี้" },
  { key: "lastMonth", label: "เดือนที่ผ่านมา" },
  { key: "custom", label: "กำหนดเอง" },
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number]["key"];

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** ช่วงวันที่ (YYYY-MM-DD, ตามเวลาไทย) ของปุ่มลัด; today มาจาก todayInBangkok() */
export function presetRange(preset: DatePreset, today: string): { from: string; to: string } | null {
  const t = new Date(`${today}T00:00:00Z`);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "week": {
      // สัปดาห์เริ่มวันจันทร์
      const dow = (t.getUTCDay() + 6) % 7;
      const start = new Date(t);
      start.setUTCDate(t.getUTCDate() - dow);
      return { from: iso(start), to: today };
    }
    case "month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "lastMonth": {
      const start = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1));
      const end = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 0));
      return { from: iso(start), to: iso(end) };
    }
    default:
      return null;
  }
}
