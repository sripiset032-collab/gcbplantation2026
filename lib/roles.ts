import type { Role } from "@/lib/types";

/**
 * Step 43: สิทธิ์ 4 บทบาท (ค่าในฐานข้อมูล → ชื่อที่แสดง)
 * - owner     = Project manager   ทำได้ทุกอย่าง กำหนดบทบาท ลบ/ยืนยันค่าใช้จ่าย อนุมัติคำขอลบการขาย
 * - executive = ผู้บริหาร          เข้าได้ทุกหน้า ดูอย่างเดียว แก้ไขไม่ได้
 * - staff     = Plantation staff  เห็นทุกหน้า วาดแปลง บันทึกงาน/ค่าใช้จ่าย/การขาย แต่ลบการขายต้องขออนุมัติ PM
 * - admin     = Admin             บันทึกกิจกรรม (วาดพื้นที่ทำงาน แนบรูป) เท่านั้น ไม่เห็นภาพรวม/ค่าใช้จ่าย/การขาย
 * - accounting = ฝ่ายบัญชี        เห็นเฉพาะหน้าส่งมอบ & PO และใบส่งสินค้า (เช็คตั๋วชั่ง) อัปเดต PO ได้
 * ฐานข้อมูลบังคับสิทธิ์เดียวกันด้วย RLS (step43-roles.sql)
 */
export const ROLES: Role[] = ["owner", "executive", "staff", "admin", "accounting"];

/** Project manager */
export const isPM = (role: Role) => role === "owner";
/** ผู้บริหาร: ดูได้ทุกหน้าแต่แก้ไม่ได้ */
export const isReadOnly = (role: Role) => role === "executive";
/** เห็นหน้าภาพรวม การเงิน การขาย และหน้าจัดการอื่น ๆ (ทุกบทบาท ยกเว้น Admin และฝ่ายบัญชี) */
export const canSeeAll = (role: Role) => role !== "admin" && role !== "accounting";
/** เห็นหน้าส่งมอบ & PO / ใบส่งสินค้า */
export const canSeeSales = (role: Role) => role !== "admin";
/** อัปเดต PO / ลงนามใบส่งสินค้า */
export const canUpdatePo = (role: Role) => role === "owner" || role === "staff" || role === "accounting";
/** บันทึกค่าใช้จ่าย / การขาย / เบิกน้ำมัน */
export const canRecordMoney = (role: Role) => role === "owner" || role === "staff";
/** บันทึกกิจกรรม งานในปฏิทิน วัดความสูง แนบรูป */
export const canLogWork = (role: Role) => role === "owner" || role === "staff" || role === "admin";
/** วาด/แก้ขอบเขตแปลงบนแผนที่ */
export const canDrawPlots = (role: Role) => role === "owner" || role === "staff";
/** เห็นกำไรสุทธิ */
export const canSeeNetProfit = (role: Role) => role === "owner" || role === "executive";

/** หน้าแรกของบทบาทที่เห็นได้บางหน้า */
export const homeOf = (role: Role) => (role === "admin" ? "/activities" : role === "accounting" ? "/deliveries" : "/dashboard");

export const READ_ONLY_ERROR = "บัญชีผู้บริหารดูข้อมูลได้อย่างเดียว แก้ไขไม่ได้";
export const PM_ONLY_ERROR = "เฉพาะ Project manager เท่านั้นที่ทำรายการนี้ได้";
export const ADMIN_BLOCKED_ERROR = "บทบาท Admin บันทึกได้เฉพาะกิจกรรมการทำงานเท่านั้น";

/** Plant ที่ผู้ใช้บันทึกงานได้ (ตรงกับ can_write_plant ในฐานข้อมูล) */
export function writablePlantIdsOf(
  profile: { role: Role; assigned_plant_id: string | null },
  plants: { id: string }[],
): string[] {
  if (profile.role === "owner") return plants.map((p) => p.id);
  if (profile.role === "staff" || profile.role === "admin")
    return profile.assigned_plant_id ? [profile.assigned_plant_id] : plants.map((p) => p.id);
  return [];
}
