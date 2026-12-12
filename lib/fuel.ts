import type { SupabaseClient } from "@supabase/supabase-js";

/** Fuel types offered when the category is fuel (must match expenses_fuel_type_check) */
export const FUEL_TYPES = ["ดีเซล", "เบนซิน 95"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

/** Machines used before the step-19 SQL creates public.fuel_machines */
export const DEFAULT_FUEL_MACHINES = ["แทรคเตอร์พี่จ๋า", "เครื่องตัดหญ้า", "ปั๊มน้ำห้วยแร่", "รถตัด"];

/** Machine counted as the cutting truck before the step-20 SQL adds fuel_machines.is_cutter */
export const DEFAULT_CUTTER = "รถตัด";

export interface FuelAllocation {
  machine: string;
  amount: number;
  /** หมายเหตุว่าใช้ทำอะไร เช่น แทรคเตอร์ "ทอยหญ้าขึ้นรถสิบล้อ" (step 20c) */
  note?: string;
  /** ใช้ทำกิจกรรมอะไร (step 30) — one of FUEL_PURPOSES keys */
  purpose?: string;
}

/** ประเภทรถ (step 30, must match fuel_machines_vehicle_type_check) */
export const VEHICLE_TYPES = ["รถตัด", "แทรคเตอร์", "รถบรรทุก/ขนส่ง", "ปั๊มน้ำ", "เครื่องตัดหญ้า", "อื่นๆ", "แกลลอน/สต็อก"] as const;
/** Step 30b: เงินที่แบ่งให้ "เครื่อง" ประเภทนี้ = ซื้อเก็บเข้าแกลลอน ยังไม่นับว่าใช้ จนกว่าจะบันทึกเบิกให้รถ */
export const STOCK_TYPE = "แกลลอน/สต็อก";
export const isStockType = (t: string) => t === STOCK_TYPE;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const VEHICLE_ICON: Record<VehicleType, string> = {
  รถตัด: "🚜",
  แทรคเตอร์: "🚜",
  "รถบรรทุก/ขนส่ง": "🚛",
  ปั๊มน้ำ: "💧",
  เครื่องตัดหญ้า: "✂️",
  อื่นๆ: "⚙️",
  "แกลลอน/สต็อก": "🛢️",
};

/** เดาประเภทรถจากชื่อ ใช้ก่อนรัน SQL ขั้นที่ 30 หรือเมื่อยังไม่ได้ตั้ง (same rules as the SQL backfill) */
export function guessVehicleType(name: string, isCutter = false): VehicleType {
  if (/แกลลอน|สต็อก|สต๊อก|gallon/i.test(name) || name.trim() === "อื่นๆ") return "แกลลอน/สต็อก";
  if (isCutter || name.includes("รถตัด")) return "รถตัด";
  if (/แทร[คก]|tractor|รถไถ/i.test(name)) return "แทรคเตอร์";
  if (/ปั๊ม|ปั้ม|สูบน้ำ|pump/i.test(name)) return "ปั๊มน้ำ";
  if (/เครื่องตัดหญ้า|ตัดหญ้าสะพาย/.test(name)) return "เครื่องตัดหญ้า";
  if (/บรรทุก|สิบล้อ|หกล้อ|กระบะ|ขนส่ง|truck/i.test(name)) return "รถบรรทุก/ขนส่ง";
  return "อื่นๆ";
}

/**
 * ใช้น้ำมันทำกิจกรรมอะไร (step 30). forCut = นับเป็นน้ำมันงานตัด แล้วหารด้วยตันที่ตัด
 * tone = Tailwind classes for the chip.
 */
export interface FuelPurpose {
  key: string;
  label: string;
  /** นับเป็นน้ำมันงานตัด แล้วหารด้วยตันที่ตัด */
  forCut: boolean;
  tone: string;
}

/** Built-in list (used before the step-30c SQL creates public.fuel_purposes, and to seed it) */
export const FUEL_PURPOSES: FuelPurpose[] = [
  { key: "ตัดหญ้า", label: "ตัดหญ้า", forCut: true, tone: "bg-emerald-100 text-emerald-800" },
  { key: "ทอยหญ้าขึ้นรถ", label: "ทอยในแปลง", forCut: true, tone: "bg-orange-100 text-orange-800" },
  { key: "ขนส่งไปหาลูกค้า", label: "ขนส่งไปหาลูกค้า", forCut: true, tone: "bg-amber-100 text-amber-800" },
  { key: "ให้น้ำ", label: "ให้น้ำ", forCut: false, tone: "bg-violet-100 text-violet-800" },
  { key: "ไถ/เตรียมดิน", label: "ไถ/เตรียมดิน", forCut: false, tone: "bg-sky-100 text-sky-800" },
  { key: "ไถผาน", label: "ไถผาน", forCut: false, tone: "bg-sky-100 text-sky-800" },
  { key: "ปั้นคันดิน", label: "ปั้นคันดิน", forCut: false, tone: "bg-sky-100 text-sky-800" },
  { key: "ขนอุปกรณ์", label: "ขนอุปกรณ์", forCut: false, tone: "bg-sky-100 text-sky-800" },
  { key: "ปลูก/ใส่ปุ๋ย/พ่นยา", label: "ปลูก/ใส่ปุ๋ย/พ่นยา", forCut: false, tone: "bg-lime-100 text-lime-800" },
  { key: "อื่นๆ", label: "อื่นๆ", forCut: false, tone: "bg-slate-100 text-slate-700" },
];
export const UNKNOWN_PURPOSE = "ไม่ระบุ";

const BUILTIN = new Map(FUEL_PURPOSES.map((p) => [p.key, p]));
const toneFor = (key: string, forCut: boolean) => BUILTIN.get(key)?.tone ?? (forCut ? "bg-orange-100 text-orange-800" : "bg-sky-100 text-sky-800");
export const labelForPurpose = (key: string) => BUILTIN.get(key)?.label ?? key;

/** A purpose name typed by a user: 1–40 characters, not the "ไม่ระบุ" placeholder */
export function validPurposeName(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  return n.length > 0 && n.length <= 40 && n !== UNKNOWN_PURPOSE;
}

export function purposeInfo(key: string, list: FuelPurpose[] = FUEL_PURPOSES): FuelPurpose {
  return (
    list.find((p) => p.key === key) ??
    (key && key !== UNKNOWN_PURPOSE
      ? // purpose that was deleted/hidden from the list: keep its name, count it only if it is a built-in cut job
        { key, label: labelForPurpose(key), forCut: BUILTIN.get(key)?.forCut ?? false, tone: toneFor(key, BUILTIN.get(key)?.forCut ?? false) }
      : { key: UNKNOWN_PURPOSE, label: UNKNOWN_PURPOSE, forCut: false, tone: "bg-rose-100 text-rose-700" })
  );
}

export interface FuelPurposeList {
  /** active ones, in display order */
  list: FuelPurpose[];
  /** every row incl. hidden ones (settings page) */
  all: (FuelPurpose & { active: boolean; sortOrder: number })[];
  /** false = table missing (built-in list) */
  managed: boolean;
}

/** Step 30c: งานที่ใช้น้ำมัน แก้/เพิ่มได้ในหน้าตั้งค่า (public.fuel_purposes) */
export async function loadFuelPurposes(supabase: SupabaseClient): Promise<FuelPurposeList> {
  const { data, error } = await supabase.from("fuel_purposes").select("*").order("sort_order").order("name");
  if (error || !data) {
    return { list: FUEL_PURPOSES, all: FUEL_PURPOSES.map((p, i) => ({ ...p, active: true, sortOrder: i + 1 })), managed: false };
  }
  const all = data.map((r) => {
    const key = r.name as string;
    const forCut = r.for_cut === true;
    return { key, label: labelForPurpose(key), forCut, tone: toneFor(key, forCut), active: r.active !== false, sortOrder: Number(r.sort_order) || 0 };
  });
  return { list: all.filter((p) => p.active).map(({ key, label, forCut, tone }) => ({ key, label, forCut, tone })), all, managed: true };
}

/** งานที่เลือกให้ก่อน ตามประเภทรถ (แทรคเตอร์/อื่นๆ ต้องเลือกเอง) */
export function defaultPurpose(type: VehicleType): string | null {
  if (type === "รถตัด" || type === "เครื่องตัดหญ้า") return "ตัดหญ้า";
  if (type === "ปั๊มน้ำ") return "ให้น้ำ";
  if (type === "รถบรรทุก/ขนส่ง") return "ขนส่งไปหาลูกค้า";
  return null;
}

/** Purpose of one allocation: saved value → guessed from the note → default of the vehicle type */
export function purposeOf(a: FuelAllocation, type: VehicleType): string {
  if (validPurposeName(a.purpose)) return a.purpose!;
  const n = a.note ?? "";
  if (/ทอย|ขึ้นรถ/.test(n)) return "ทอยหญ้าขึ้นรถ";
  if (/ขนส่ง|ลูกค้า|ส่งหญ้า/.test(n)) return "ขนส่งไปหาลูกค้า";
  if (/ให้น้ำ|รดน้ำ|สูบน้ำ/.test(n)) return "ให้น้ำ";
  if (/ไถ|พรวน|เตรียมดิน|ยกร่อง/.test(n)) return "ไถ/เตรียมดิน";
  if (/ปลูก|ปุ๋ย|พ่นยา|ฉีดยา/.test(n)) return "ปลูก/ใส่ปุ๋ย/พ่นยา";
  if (/ตัด/.test(n)) return "ตัดหญ้า";
  return defaultPurpose(type) ?? UNKNOWN_PURPOSE;
}

/** เครื่องที่นับเป็นค่าลากด้วยแทรคเตอร์: ชื่อมีคำว่า แทรคเตอร์/แทรกเตอร์/tractor */
export const isTractor = (name: string) => /แทร[คก]|tractor/i.test(name);

/** ตัวเลือกหมายเหตุของแทรคเตอร์ (พิมพ์อย่างอื่นเองได้) */
export const TRACTOR_PURPOSES = ["ทอยหญ้าขึ้นรถสิบล้อ", "ขนส่งไปหาลูกค้า"] as const;

export interface FuelMachine {
  /** null when the step-19 SQL has not been run yet (built-in list) */
  id: string | null;
  name: string;
  sortOrder: number;
  active: boolean;
  /** Fuel for this machine counts toward the cutting cost (บาท/ตัน) — step 20 */
  isCutter: boolean;
  /** ประเภทรถ (step 30; guessed from the name until set) */
  vehicleType: VehicleType;
  /** false = guessed (column missing or not set yet) */
  vehicleTypeSet: boolean;
}

export interface FuelMachineList {
  machines: FuelMachine[];
  /** false = table missing, showing the built-in four */
  managed: boolean;
}

/** Categories that get the fuel section (ค่าน้ำมัน, even if renamed slightly) */
export function isFuelCategory(category: string): boolean {
  return category.includes("น้ำมัน");
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function allocationTotal(list: FuelAllocation[] | null | undefined): number {
  return round2((list ?? []).reduce((s, a) => s + (Number(a.amount) || 0), 0));
}

/** Parse the jsonb column defensively */
export function parseAllocation(raw: unknown): FuelAllocation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => {
      const note = String((x as FuelAllocation)?.note ?? "").trim();
      const purpose = String((x as FuelAllocation)?.purpose ?? "").trim();
      return {
        machine: String((x as FuelAllocation)?.machine ?? "").trim(),
        amount: Number((x as FuelAllocation)?.amount) || 0,
        ...(note ? { note } : {}),
        ...(validPurposeName(purpose) ? { purpose } : {}),
      };
    })
    .filter((a) => a.machine && a.amount > 0);
}

export async function loadFuelMachines(supabase: SupabaseClient): Promise<FuelMachineList> {
  // select("*") so the list still loads before the step-20 SQL adds is_cutter
  const { data, error } = await supabase.from("fuel_machines").select("*").order("sort_order").order("name");
  if (error || !data) {
    return {
      managed: false,
      machines: DEFAULT_FUEL_MACHINES.map((name, i) => ({
        id: null,
        name,
        sortOrder: i + 1,
        active: true,
        isCutter: name === DEFAULT_CUTTER,
        vehicleType: guessVehicleType(name, name === DEFAULT_CUTTER),
        vehicleTypeSet: false,
      })),
    };
  }
  return {
    managed: true,
    machines: data.map((m) => {
      const isCutter = typeof m.is_cutter === "boolean" ? m.is_cutter : m.name === DEFAULT_CUTTER;
      const set = (VEHICLE_TYPES as readonly string[]).includes(m.vehicle_type);
      return {
        id: m.id as string,
        name: m.name as string,
        sortOrder: Number(m.sort_order) || 0,
        active: m.active !== false,
        isCutter,
        vehicleType: set ? (m.vehicle_type as VehicleType) : guessVehicleType(m.name as string, isCutter),
        vehicleTypeSet: set,
      };
    }),
  };
}

/** Names of machines whose fuel is the cutting truck's */
export function cutterNames(list: FuelMachineList): string[] {
  return list.machines.filter((m) => m.isCutter).map((m) => m.name);
}

/** machine name → ประเภทรถ (machines no longer in the list are guessed from their name) */
export function vehicleTypeMap(list: FuelMachineList): Record<string, VehicleType> {
  return Object.fromEntries(list.machines.map((m) => [m.name, m.vehicleType]));
}

export function vehicleTypeOf(map: Record<string, VehicleType>, machine: string): VehicleType {
  return map[machine] ?? guessVehicleType(machine);
}
