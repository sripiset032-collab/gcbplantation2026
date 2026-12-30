import { PLANTING_STAGE, REPAIR_STAGE, STAGES } from "@/lib/constants";

/**
 * Step 69: แยกต้นทุนเชิงลงทุนออกจากค่าดำเนินงาน
 * ใช้ "ขั้นตอน" ของบิลเป็นตัวแยก (ไม่มีช่องซ้ำให้กรอก): เพาะปลูก / งานซ่อม = เงินลงทุน, นอกนั้น = ดำเนินงาน
 */
export type CostKind = "planting" | "repair" | "operating";

export const PLANTING_NAME: string = STAGES[PLANTING_STAGE];
export const REPAIR_NAME: string = STAGES[REPAIR_STAGE];

export const COST_KINDS: { key: CostKind; label: string; short: string; hint: string; color: string; chip: string }[] = [
  { key: "planting", label: "ลงทุน: เพาะปลูก", short: "เพาะปลูก", hint: "ท่อนพันธุ์ ค่าแรงปลูก ปุ๋ยรองพื้น ฯลฯ", color: "#16A34A", chip: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  { key: "repair", label: "ลงทุน: งานซ่อม", short: "งานซ่อม", hint: "ค่าอะไหล่ ค่าแรงซ่อม ฯลฯ", color: "#D97706", chip: "bg-amber-50 text-amber-800 ring-amber-200" },
  { key: "operating", label: "ค่าดำเนินงาน", short: "ดำเนินงาน", hint: "งานประจำ น้ำมัน ค่าแรง ขนส่ง", color: "#0EA5E9", chip: "bg-sky-50 text-sky-800 ring-sky-200" },
];

export const COST_KIND_LABEL = Object.fromEntries(COST_KINDS.map((k) => [k.key, k.label])) as Record<CostKind, string>;

export function costKindOf(stageName: string | null | undefined): CostKind {
  if (stageName === PLANTING_NAME) return "planting";
  if (stageName === REPAIR_NAME) return "repair";
  return "operating";
}

/** ขั้นตอนที่ต้องบันทึกเมื่อเลือกประเภทต้นทุน (ดำเนินงาน: เก็บขั้นเดิมไว้ถ้าไม่ใช่ขั้นลงทุน) */
export function stageForKind(kind: CostKind, current: string | null): string | null {
  if (kind === "planting") return PLANTING_NAME;
  if (kind === "repair") return REPAIR_NAME;
  return costKindOf(current) === "operating" ? current : null;
}

export type CostByKind = Record<CostKind, number>;

export function sumByKind<T>(rows: T[], stageOf: (r: T) => string | null, amountOf: (r: T) => number): CostByKind {
  const out: CostByKind = { planting: 0, repair: 0, operating: 0 };
  for (const r of rows) out[costKindOf(stageOf(r))] += amountOf(r);
  return out;
}
