import type { Role } from "@/lib/types";

export const STAGES = ["เตรียมดิน", "เพาะปลูก", "บำรุงรักษา", "เก็บเกี่ยว", "ขนส่งส่งมอบ", "งานซ่อม"] as const;

/** Step 69: ขั้นที่ 6 งานซ่อม ไม่วัดเป็น % พื้นที่ จึงไม่รวมในความคืบหน้าเฉลี่ย (ยังคิดจาก 5 ขั้นเดิม) */
export const REPAIR_STAGE = 5;
export const PLANTING_STAGE = 1;
export const AREA_STAGES = STAGES.slice(0, REPAIR_STAGE);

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
  owner: "Project manager",
  executive: "ผู้บริหาร",
  staff: "Plantation staff",
  admin: "Admin",
  accounting: "ฝ่ายบัญชี",
};

/** Step 43: คำอธิบายสั้นของแต่ละบทบาท (หน้าจัดการผู้ใช้) */
export const ROLE_HINTS: Record<Role, string> = {
  owner: "ทำได้ทุกอย่าง กำหนดบทบาท ลบ/ยืนยันค่าใช้จ่าย อนุมัติคำขอลบการขาย",
  executive: "เข้าได้ทุกหน้า ดูอย่างเดียว แก้ไขไม่ได้",
  staff: "เห็นทุกหน้า วาดแปลง บันทึกงาน ค่าใช้จ่าย การขาย (ลบการขายต้องขออนุมัติ PM)",
  admin: "บันทึกกิจกรรมการทำงาน วาดพื้นที่ แนบรูป เท่านั้น (ไม่เห็นภาพรวม/ค่าใช้จ่าย)",
  accounting: "เห็นเฉพาะหน้าส่งมอบ & PO และใบส่งสินค้า เพื่อเช็คตั๋วชั่ง อัปเดต PO ได้",
};

export const STORAGE_BUCKET = "evidences";

export const ALL_PLANTS_LABEL = "ทุก Plant (ภาพรวมทั้งหมด)";
