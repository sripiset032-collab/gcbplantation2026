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

export const PO_STATUSES = ["รอหลักฐาน PO", "แนบ PO เรียบร้อย", "วางบิลแล้ว"] as const;

export const ROLE_LABELS: Record<Role, string> = {
  owner: "ผู้บริหาร",
  admin: "ฝ่ายบัญชี / ธุรการ",
  staff: "หัวหน้าแปลง",
};

export const STORAGE_BUCKET = "evidences";

export const ALL_PLANTS_LABEL = "ทุก Plant (ภาพรวมทั้งหมด)";
