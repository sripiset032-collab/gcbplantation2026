/** Step 47c — report sections that can be left out of the export (?hide=a-b-c). */
export const REPORT_SECTIONS = [
  { key: "kpi", label: "KPI 6 ใบ" },
  { key: "target", label: "ความคืบหน้าเทียบเป้าหมาย" },
  { key: "cost", label: "ต้นทุนแยกตามหมวด" },
  { key: "trend", label: "แนวโน้มรายได้และต้นทุน" },
  { key: "activity", label: "ความคืบหน้ากิจกรรม" },
  { key: "product", label: "จำนวนตันเทียบแผน ราย Product" },
  { key: "site", label: "ผลการดำเนินงานรายพื้นที่" },
] as const;

export type SectionKey = (typeof REPORT_SECTIONS)[number]["key"];

export function parseHide(raw: string | undefined): Set<SectionKey> {
  const keys = new Set(REPORT_SECTIONS.map((s) => s.key as string));
  return new Set((raw ?? "").split("-").filter((k) => keys.has(k)) as SectionKey[]);
}
