"use client";

import clsx from "clsx";
import { BellRing, ChevronRight, CircleCheck, FileClock, FileWarning, Scale, TrendingDown, TriangleAlert, WalletCards } from "lucide-react";
import type { DeliveryRow } from "@/components/deliveries/delivery-table";
import type { DeliveryFilters } from "@/components/deliveries/filter-panel";
import { monthLabel, monthProgress, type SalesTarget } from "@/lib/delivery-analytics";
import { formatBahtExact, formatNumber } from "@/lib/format";

/** ข้อมูลไม่ครบ: ไม่มีทะเบียนรถ / น้ำหนักหรือราคาเป็นศูนย์ / ไม่มีวันกำหนดชำระ */
export function isIncomplete(d: DeliveryRow): boolean {
  return !d.truckPlate?.trim() || d.netWeightTons <= 0 || d.pricePerTon <= 0 || !d.paymentDueDate;
}

type Level = "high" | "medium" | "info";
interface Alert {
  id: string;
  level: Level;
  icon: typeof BellRing;
  title: string;
  detail: string;
  patch?: Partial<DeliveryFilters>;
}

/** ศูนย์แจ้งเตือนผู้บริหาร (step 28) — กดแล้วเปิดตารางพร้อมตัวกรอง */
export function AlertCenter({
  rows,
  allRows,
  targets,
  today,
  filters,
  onOpen,
  onShowTarget,
}: {
  rows: DeliveryRow[];
  allRows: DeliveryRow[];
  targets: SalesTarget[];
  today: string;
  filters: DeliveryFilters;
  onOpen: (patch: Partial<DeliveryFilters>) => void;
  onShowTarget: () => void;
}) {
  const sum = (list: DeliveryRow[], f: (d: DeliveryRow) => number) => list.reduce((a, d) => a + f(d), 0);
  const pendingPo = rows.filter((d) => d.poStatus === "รอหลักฐาน PO");
  const overdue = rows.filter((d) => d.pay === "เกินกำหนดชำระ");
  const unpaid = rows.filter((d) => d.pay !== "ชำระแล้ว");
  const noTicket = rows.filter((d) => !d.ticketUrl);
  const incomplete = rows.filter(isIncomplete);
  const month = today.slice(0, 7);
  const p = monthProgress(allRows, targets, month, today, { plantId: filters.plant || undefined, product: filters.product || undefined });

  const alerts: Alert[] = [];
  if (overdue.length)
    alerts.push({ id: "overdue", level: "high", icon: TriangleAlert, title: `เกินกำหนดชำระ ${formatNumber(overdue.length)} รายการ`, detail: `ค้าง ${formatBahtExact(sum(overdue, (d) => d.totalAmount - d.paid))}`, patch: { payment: "เกินกำหนดชำระ", po: "", flag: "" } });
  if (p.targetTons > 0 && p.volumePct !== null && p.volumePct / 100 < p.elapsed && p.daysLeft > 0)
    alerts.push({
      id: "plan",
      level: "high",
      icon: TrendingDown,
      title: `ยอดส่ง ${monthLabel(month)} ต่ำกว่าแผน`,
      detail: `ได้ ${p.volumePct.toLocaleString("th-TH", { maximumFractionDigits: 1 })}% ของเป้า ขณะที่เดือนผ่านไป ${(p.elapsed * 100).toLocaleString("th-TH", { maximumFractionDigits: 0 })}% · ต้องส่ง ${(p.requiredPerDay ?? 0).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน/วัน`,
    });
  if (pendingPo.length)
    alerts.push({ id: "po", level: "medium", icon: FileClock, title: `ยังไม่มีหลักฐาน PO ${formatNumber(pendingPo.length)} รายการ`, detail: formatBahtExact(sum(pendingPo, (d) => d.totalAmount)), patch: { po: "รอหลักฐาน PO", payment: "", flag: "" } });
  if (unpaid.length)
    alerts.push({ id: "unpaid", level: "medium", icon: WalletCards, title: `ค้างชำระ ${formatNumber(unpaid.length)} รายการ`, detail: formatBahtExact(sum(unpaid, (d) => d.totalAmount - d.paid)), patch: { payment: "__unpaid", po: "", flag: "" } });
  if (noTicket.length)
    alerts.push({ id: "ticket", level: "info", icon: Scale, title: `ไม่มีหลักฐานการชั่งน้ำหนัก ${formatNumber(noTicket.length)} รายการ`, detail: "ยังไม่ได้แนบรูปใบชั่ง", patch: { flag: "no_ticket", po: "", payment: "" } });
  if (incomplete.length)
    alerts.push({ id: "incomplete", level: "info", icon: FileWarning, title: `ข้อมูลไม่ครบ ${formatNumber(incomplete.length)} รายการ`, detail: "ขาดทะเบียนรถ / น้ำหนัก / ราคา / วันกำหนดชำระ", patch: { flag: "incomplete", po: "", payment: "" } });

  return (
    <section aria-label="ศูนย์แจ้งเตือน" className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_16px_-8px_rgba(15,23,42,0.08)]">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-[#0F172A]">
        <BellRing className="size-5 text-[#007F5F]" aria-hidden /> เรื่องที่ต้องติดตาม
        {alerts.length > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-[#DC2626]">{alerts.length}</span>}
      </h2>
      {alerts.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-[#E8F5EE] px-4 py-3 text-sm text-[#064E3B]">
          <CircleCheck className="size-5" aria-hidden /> ไม่มีเรื่องค้าง ทุกอย่างเรียบร้อย
        </p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {alerts.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => (a.patch ? onOpen(a.patch) : onShowTarget())}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition hover:-translate-y-px hover:shadow-sm",
                    a.level === "high" && "border-red-200 bg-red-50/60",
                    a.level === "medium" && "border-amber-200 bg-amber-50/60",
                    a.level === "info" && "border-[#E2E8F0] bg-[#F8FAF9]",
                  )}
                >
                  <span className={clsx("grid size-9 shrink-0 place-items-center rounded-full", a.level === "high" ? "bg-red-100 text-[#DC2626]" : a.level === "medium" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600")}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[#0F172A]">{a.title}</span>
                    <span className="block truncate text-xs text-[#64748B]">{a.detail}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-[#94A3B8]" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-[#94A3B8]">แจ้งเตือนผลผลิตต่อไร่ ต้นทุนต่อตัน และกำไร จะเพิ่มใน Phase 3 (ต้องมีค่าเป้าหมายก่อน)</p>
    </section>
  );
}
