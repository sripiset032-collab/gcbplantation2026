/** Step 49: why work was late / not as planned (chosen when a task is partial, moved or skipped). Client-safe. */
export const DELAY_CAUSES = [
  "ฝนตก / สภาพอากาศ",
  "พื้นที่แฉะ / เข้าแปลงไม่ได้",
  "เครื่องจักรเสีย",
  "คนไม่พอ",
  "น้ำมัน / วัสดุ / อะไหล่ไม่พอ",
  "รอรถ / รอลูกค้า",
  "ย้ายไปทำงานด่วนอื่น",
  "อื่นๆ",
] as const;

export const cleanCause = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return (DELAY_CAUSES as readonly string[]).includes(s) ? s : null;
};
