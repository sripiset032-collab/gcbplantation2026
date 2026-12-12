"use client";

import clsx from "clsx";
import {
  AlertTriangle,
  CircleCheck,
  Clock3,
  FileText,
  FileX2,
  Fuel,
  Hammer,
  HardHat,
  Leaf,
  Lock,
  Receipt,
  Tractor,
  Truck,
  Wheat,
  Wrench,
  Zap,
  Droplets,
  type LucideIcon,
} from "lucide-react";
import type { CutCostMap } from "@/lib/cut-cost";
import type { ExpenseItem } from "@/lib/expenses";
import { billStatus } from "@/lib/expense-dashboard";
import { formatBaht, formatBahtExact } from "@/lib/format";
import { PlotLink } from "@/components/plots/plot-link";

export const isPdf = (url: string) => url.toLowerCase().split("?")[0].endsWith(".pdf");

/** ไอคอน + สีตามชื่อหมวด (หมวดมาจากตารางในฐานข้อมูล จึงจับคู่ด้วยคำในชื่อ) */
export function categoryStyle(name: string): { icon: LucideIcon; color: string } {
  const n = name.toLowerCase();
  if (n.includes("น้ำมัน")) return { icon: Fuel, color: "text-amber-500" };
  if (n.includes("หญ้า") || n.includes("พันธุ์") || n.includes("ท่อน")) return { icon: Wheat, color: "text-lime-600" };
  if (n.includes("ซ่อม") || n.includes("อะไหล่")) return { icon: Wrench, color: "text-slate-600" };
  if (n.includes("ปุ๋ย") || n.includes("ดิน") || n.includes("สาร") || n.includes("ยา")) return { icon: Leaf, color: "text-emerald-600" };
  if (n.includes("แรง") || n.includes("จ้าง")) return { icon: HardHat, color: "text-orange-500" };
  if (n.includes("ขนส่ง") || n.includes("รถ")) return { icon: Truck, color: "text-sky-600" };
  if (n.includes("เช่า") || n.includes("เครื่องจักร")) return { icon: Tractor, color: "text-violet-600" };
  if (n.includes("ไฟ")) return { icon: Zap, color: "text-yellow-500" };
  if (n.includes("น้ำ")) return { icon: Droplets, color: "text-sky-500" };
  if (n.includes("ก่อสร้าง") || n.includes("อุปกรณ์")) return { icon: Hammer, color: "text-stone-600" };
  return { icon: Receipt, color: "text-slate-500" };
}

export function CategoryCell({ name }: { name: string }) {
  const { icon: Icon, color } = categoryStyle(name);
  return (
    <span className="inline-flex items-center gap-2 font-medium text-[#0F172A]">
      <Icon className={clsx("size-[18px] shrink-0", color)} aria-hidden />
      <span className="leading-snug">{name}</span>
    </span>
  );
}

export function StatusPill({ e, small = false }: { e: ExpenseItem; small?: boolean }) {
  const s = billStatus(e);
  const base = clsx(
    "inline-flex items-center gap-1 whitespace-nowrap rounded-full font-medium ring-1 ring-inset",
    small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
  );
  if (s === "auto")
    return (
      <span className={clsx(base, "bg-sky-50 text-[#0284C7] ring-sky-200")} title="ลงให้อัตโนมัติจากการขาย แก้ที่รายการขาย">
        <Lock className="size-3.5" aria-hidden /> อัตโนมัติ
      </span>
    );
  if (s === "verified")
    return (
      <span className={clsx(base, "bg-emerald-50 text-[#16A34A] ring-emerald-200")} title={e.verifiedByName ? `ยืนยันโดย ${e.verifiedByName}` : undefined}>
        <CircleCheck className="size-3.5" aria-hidden /> ยืนยันแล้ว
      </span>
    );
  return (
    <span className={clsx(base, "bg-amber-50 text-[#D97706] ring-amber-200")}>
      <Clock3 className="size-3.5" aria-hidden /> รอยืนยัน
    </span>
  );
}

export function CheckBadge({ reasons }: { reasons: string[] }) {
  if (!reasons.length) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-[#DC2626] ring-1 ring-red-200 ring-inset" title={reasons.join(" · ")}>
      <AlertTriangle className="size-3" aria-hidden /> ต้องตรวจสอบ
    </span>
  );
}

export function ReceiptThumb({ e, onOpen, size = "md" }: { e: ExpenseItem; onOpen: () => void; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-9" : "size-11";
  if (e.deliveryId) return <span className="text-slate-400">-</span>;
  if (!e.receiptUrl)
    return (
      <span className={clsx("inline-grid place-items-center rounded-lg border border-dashed border-red-200 bg-red-50/50 text-red-400", box)} title="ไม่มีเอกสาร">
        <FileX2 className="size-4" aria-hidden />
        <span className="sr-only">ไม่มีเอกสาร</span>
      </span>
    );
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation();
        onOpen();
      }}
      className={clsx("relative inline-grid place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 shadow-sm hover:ring-2 hover:ring-emerald-400", box)}
      aria-label={`ดูใบเสร็จ ${e.category}`}
    >
      <span className="absolute inset-0 overflow-hidden rounded-lg">
        {isPdf(e.receiptUrl) ? (
          <FileText className="m-auto mt-2 size-5" aria-hidden />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={e.receiptUrl} alt="" loading="lazy" className="size-full object-cover" />
        )}
      </span>
      <CircleCheck className="absolute -right-1.5 -bottom-1.5 size-4 rounded-full bg-white text-[#16A34A]" aria-hidden />
    </button>
  );
}

/** Step 24: plots of a split bill, e.g. "A1-1 60% (฿600) · A1-2 40% (฿400)" */
export function SplitPlots({ e }: { e: ExpenseItem }) {
  if (!e.plotSplit) return null;
  const unit = (p: NonNullable<ExpenseItem["plotSplit"]>["plots"][number]) =>
    e.plotSplit!.mode === "tons" && p.tons != null
      ? `${p.tons.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน`
      : `${(p.percent ?? p.share * 100).toLocaleString("th-TH", { maximumFractionDigits: 2 })}%`;
  return (
    <span>
      {e.plotSplit.plots.map((p, i) => (
        <span key={p.subPlotId} className="whitespace-nowrap">
          {i > 0 && " · "}
          <PlotLink id={p.subPlotId} name={p.name} /> {unit(p)} ({formatBaht(p.amount)})
        </span>
      ))}
    </span>
  );
}

/** "ห้วยแร่ / A1-3" · "สร่างโศก / ส่วนกลาง" · "ห้วยแร่ / แบ่ง 3 แปลง" */
export function PlantPlot({ e }: { e: ExpenseItem }) {
  return (
    <span className="whitespace-nowrap text-[#0F172A]">
      {e.plantName} /{" "}
      {e.plotSplit ? (
        <span className="font-medium text-[#007D60]" title={e.plotSplit.plots.map((p) => p.name).join(", ")}>
          แบ่ง {e.plotSplit.plots.length} แปลง
        </span>
      ) : e.subPlotName ? (
        <PlotLink id={e.subPlotId} name={e.subPlotName} />
      ) : (
        <span className="text-[#7C3AED]">ส่วนกลาง</span>
      )}
    </span>
  );
}

function formatDecimal(n: number, digits: number): string {
  return n.toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fuelLine(e: ExpenseItem): string | null {
  if (!e.fuelType && !e.fuelPricePerLiter) return null;
  const liters = e.fuelPricePerLiter ? e.amount / e.fuelPricePerLiter : null;
  return [e.fuelType, liters ? `${formatDecimal(liters, 2)} ลิตร` : null, e.fuelPricePerLiter ? `× ${formatDecimal(e.fuelPricePerLiter, 2)} บ./ลิตร` : null]
    .filter(Boolean)
    .join(" ");
}

export function FuelDetails({ e, cutters, cutCosts }: { e: ExpenseItem; cutters: string[]; cutCosts: CutCostMap }) {
  if (!e.fuelType && e.fuelAllocation.length === 0) return null;
  const cutterFuel = e.fuelAllocation.filter((a) => cutters.includes(a.machine)).reduce((s, a) => s + a.amount, 0);
  const day = cutterFuel > 0 ? cutCosts[e.expenseDate] : undefined;
  return (
    <div className="space-y-1.5">
      {fuelLine(e) && <p className="text-sm text-amber-800">{fuelLine(e)}</p>}
      {e.fuelAllocation.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {e.fuelAllocation.map((a) => (
            <li key={a.machine} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
              {a.machine}
              {a.purpose ? ` · ${a.purpose}` : ""} {formatBahtExact(a.amount)}
              {a.note && <span className="text-slate-500"> · {a.note}</span>}
            </li>
          ))}
        </ul>
      )}
      {cutterFuel > 0 && (
        <p className="inline-block rounded-md bg-amber-50 px-2 py-0.5 text-[11px] text-amber-900 ring-1 ring-amber-200">
          {day?.perTon != null ? (
            <>
              ค่าตัดวันนั้น <strong>{formatBahtExact(day.perTon)}/ตัน</strong> (น้ำมันรถตัดทั้งวัน {formatBahtExact(day.fuel)} ÷ {formatDecimal(day.tons, 3)} ตัน)
            </>
          ) : (
            <>ค่าตัด บาท/ตัน: ยังไม่มีตันของวันนี้</>
          )}
        </p>
      )}
    </div>
  );
}

/** 12 ธ.ค. 69 */
export function shortThaiDate(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${d} ${months[m - 1]} ${String((y + 543) % 100).padStart(2, "0")}`;
}

export const money2 = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
