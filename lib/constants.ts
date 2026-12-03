import type { Role } from "@/lib/types";

export const STAGES = ["เตรียมดิน", "เพาะปลูก", "บำรุงรักษา", "เก็บเกี่ยว", "ขนส่งส่งมอบ"] as const;

export const EXPENSE_CATEGORIES = [
  "ค่าน้ำมัน",
  "ค่าแรงงาน",
  "ค่าซ่อมเครื่องจักร",
  "ค่าเช่าอุปกรณ์",
  "ค่าขนส่ง",
  "ค่าปุ๋ยและพันธุ์",
] as const;

export const ACTIVITY_STATUSES = ["เสร็จสิ้น", "กำลังดำเนินการ", "ล่าช้า"] as const;

/** Products sold to customers (deliveries.product) */
export const PRODUCTS = ["หญ้าสดสับ", "หญ้าแห้ง", "หญ้าหมัก"] as const;
export type Product = (typeof PRODUCTS)[number];

/** How each product is written on the customer's delivery note */
export const PRODUCT_DOC: Record<string, { th: string; en: string }> = {
  หญ้าสดสับ: { th: "หญ้าเนเปียร์สับ (สด)", en: "Fresh Chopped Napier Grass" },
  หญ้าแห้ง: { th: "หญ้าเนเปียร์แห้ง", en: "Napier Hay" },
  หญ้าหมัก: { th: "หญ้าเนเปียร์หมัก", en: "Napier Grass Silage" },
};

export const PO_STATUSES = ["รอหลักฐาน PO", "แนบ PO เรียบร้อย", "วางบิลแล้ว"] as const;

export const ROLE_LABELS: Record<Role, string> = {
  owner: "ผู้บริหาร",
  admin: "ฝ่ายบัญชี / ธุรการ",
  staff: "หัวหน้าแปลง",
};

export const STORAGE_BUCKET = "evidences";

export const ALL_PLANTS_LABEL = "ทุก Plant (ภาพรวมทั้งหมด)";
