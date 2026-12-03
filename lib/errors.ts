export type ActionResult = { ok: true } | { ok: false; error: string };

interface DbError {
  code?: string;
  message: string;
  details?: string | null;
}

/** Translate a Supabase/Postgres error into a Thai message for the UI. */
export function thaiDbError(error: DbError): string {
  switch (error.code) {
    case "23505":
      return "ข้อมูลซ้ำกับรายการที่มีอยู่แล้ว (เช่น รหัส Plant หรือชื่อแปลงย่อยซ้ำ)";
    case "23503":
      return "ลบไม่ได้ เพราะยังมีข้อมูลอื่นอ้างอิงอยู่ (เช่น ค่าใช้จ่ายหรือการส่งมอบ)";
    case "23514":
      return "ข้อมูลไม่ถูกต้องตามเงื่อนไขของระบบ กรุณาตรวจสอบตัวเลขและตัวเลือกอีกครั้ง";
    case "42501":
      return "คุณไม่มีสิทธิ์ทำรายการนี้";
    case "P0001":
      return error.message;
    default:
      return `บันทึกไม่สำเร็จ: ${error.message}`;
  }
}

export const NO_PERMISSION = "คุณไม่มีสิทธิ์ทำรายการนี้ หรือรายการนี้ถูกลบไปแล้ว";
