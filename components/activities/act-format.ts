/** Step 29: ตัวช่วยแสดงตัวเลข — null/ไม่มีข้อมูลแสดง "N/A" (ไม่แสดงเป็น 0) */
export const NA = "N/A";
export const num = (x: number | null | undefined, digits = 2) =>
  x === null || x === undefined || !Number.isFinite(x) ? NA : x.toLocaleString("th-TH", { maximumFractionDigits: digits });
export const num2 = (x: number | null | undefined) =>
  x === null || x === undefined || !Number.isFinite(x) ? NA : x.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? NA : `${x.toLocaleString("th-TH", { maximumFractionDigits: 1 })}%`);
export const baht = (x: number | null | undefined) =>
  x === null || x === undefined || !Number.isFinite(x) ? NA : `฿${Math.round(x).toLocaleString("th-TH")}`;
