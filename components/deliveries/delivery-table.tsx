"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  MapPin,
  Pencil,
  Scale,
  Sprout,
  Trash2,
  Truck,
  UserRound,
} from "lucide-react";
import { NoPoNumberBadge, PaymentStatusBadge, PoStatusBadge } from "@/components/deliveries/po-status-badge";
import { PlotLink } from "@/components/plots/plot-link";
import type { DeliveryItem } from "@/lib/deliveries";
import type { PaymentStatus } from "@/lib/delivery-status";
import { formatBahtExact, formatNumber, formatThaiShortDate } from "@/lib/format";

export type DeliveryRow = DeliveryItem & { pay: PaymentStatus; paid: number };

type SortKey = "date" | "customer" | "tons" | "amount";
type Sort = { key: SortKey; dir: "asc" | "desc" };

const tonFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const yieldOf = (d: DeliveryItem) => (d.cutRai && d.cutRai > 0 ? d.netWeightTons / d.cutRai : null);
const PAGE_SIZES = [25, 50, 100] as const;

export interface RowHandlers {
  /** step 43: อัปเดต PO (PM / Plantation staff / ฝ่ายบัญชี) */
  canPo: boolean;
  /** แก้รายการขาย (PM) */
  canEdit: boolean;
  /** ลบ (PM) */
  isOwner: boolean;
  /** Plantation staff: ขออนุมัติลบ */
  canRequestDelete: boolean;
  pendingDeleteIds: Set<string>;
  onRequestDelete: (d: DeliveryItem) => void;
  onFile: (url: string, caption: string) => void;
  onPo: (d: DeliveryItem) => void;
  onEdit: (d: DeliveryItem) => void;
  onDelete: (d: DeliveryItem) => void;
}

/** ตารางรายการส่งมอบ (step 28): หัวตารางติดบน · เรียงลำดับ · แบ่งหน้า · การ์ดบนมือถือ */
export function DeliveryDataTable({
  rows,
  totals,
  focusId,
  handlers,
  resetKey,
}: {
  rows: DeliveryRow[];
  /** เปลี่ยนเมื่อผู้ใช้เปลี่ยนตัวกรอง → กลับหน้าแรก */
  resetKey: string;
  totals: { tons: number; amount: number; count: number };
  focusId: string | null;
  handlers: RowHandlers;
}) {
  const [sort, setSort] = useState<Sort>({ key: "date", dir: "desc" });
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    if (sort.key === "date" && sort.dir === "desc") return rows; // ลำดับเดิมจากฐานข้อมูล (ล่าสุดก่อน)
    const val = (d: DeliveryRow): number | string => {
      switch (sort.key) {
        case "date":
          return `${d.deliveryDate}|${d.createdAt}`;
        case "customer":
          return d.customerName;
        case "tons":
          return d.netWeightTons;
        case "amount":
          return d.totalAmount;
      }
    };
    const out = [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th");
      return sort.dir === "asc" ? c : -c;
    });
    return out;
  }, [rows, sort]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pageCount - 1);

  // กลับหน้าแรกเมื่อเปลี่ยนตัวกรอง
  useEffect(() => setPage(0), [resetKey]);

  // ลิงก์ ?focus=<id>: ไปหน้าที่มีรายการนั้น
  useEffect(() => {
    if (!focusId) return;
    const i = sorted.findIndex((d) => d.id === focusId);
    if (i < 0) return;
    setPage(Math.floor(i / pageSize));
    const t = setTimeout(() => document.querySelector(`[data-row="${focusId}"]:not([hidden])`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  const shown = sorted.slice(current * pageSize, current * pageSize + pageSize);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "customer" ? "asc" : "desc" }));
  }

  const th = "px-3 py-3 text-xs font-semibold whitespace-nowrap";
  const SortTh = ({ k, label, align = "left", className }: { k: SortKey; label: string; align?: "left" | "right"; className?: string }) => {
    const on = sort.key === k;
    const Icon = !on ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={clsx(th, align === "right" ? "text-right" : "text-left", className)}>
        <button type="button" onClick={() => toggleSort(k)} className={clsx("inline-flex items-center gap-1 rounded hover:text-white", on ? "text-white" : "text-white/85")}>
          {label}
          <Icon className={clsx("size-3.5", !on && "opacity-50")} aria-hidden />
        </button>
      </th>
    );
  };

  return (
    <section aria-label="รายการส่งมอบ" className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_16px_-8px_rgba(15,23,42,0.08)]">
      {/* คอม / แท็บเล็ตแนวนอน */}
      <div className="hidden max-h-[calc(100dvh-11rem)] overflow-auto md:block">
        <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10 bg-[#007F5F] text-white">
            <tr>
              <SortTh k="date" label="เลขที่ DN / วันที่" className="pl-5" />
              <SortTh k="customer" label="ลูกค้า / ทะเบียนรถ" />
              <th scope="col" className={clsx(th, "text-left")}>Plant / แปลงย่อย</th>
              <SortTh k="tons" label="น้ำหนัก × ราคา" align="right" />
              <SortTh k="amount" label="ยอดเงินรวม" align="right" />
              <th scope="col" className={clsx(th, "text-left")}>สถานะ PO</th>
              <th scope="col" className={clsx(th, "text-left")}>ชำระเงิน</th>
              <th scope="col" className={clsx(th, "pr-5 text-right")}>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => {
              const y = yieldOf(d);
              return (
                <tr
                  key={d.id}
                  id={`dl-${d.id}`}
                  data-row={d.id}
                  className={clsx("group align-top transition-colors hover:bg-[#F4F7F6] [&>td]:border-b [&>td]:border-[#EEF2F1]", focusId === d.id && "bg-amber-50 hover:bg-amber-50")}
                >
                  <td className="relative py-3.5 pr-3 pl-5">
                    <span className={clsx("absolute top-3 bottom-3 left-0 w-1 rounded-r", d.pay === "ชำระแล้ว" ? "bg-[#16A34A]" : d.pay === "เกินกำหนดชำระ" ? "bg-[#DC2626]" : d.poStatus === "รอหลักฐาน PO" ? "bg-[#F59E0B]" : "bg-[#007F5F]")} aria-hidden />
                    <a href={`/dn/${d.id}`} target="_blank" rel="noreferrer" className="font-semibold whitespace-nowrap text-[#0F172A] hover:text-[#007F5F] hover:underline">
                      {d.dnNumber}
                    </a>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs whitespace-nowrap text-[#64748B]">
                      <CalendarDays className="size-3.5" aria-hidden /> {formatThaiShortDate(d.deliveryDate)}
                    </p>
                  </td>
                  <td className="min-w-[12rem] px-2.5 py-3.5">
                    <CustomerName d={d} />
                    <div className="mt-1 flex flex-wrap gap-1">
                      <ProductChip product={d.product} />
                      <CutByChip cutBy={d.cutBy} />
                    </div>
                    {d.truckPlate && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#64748B]">
                        <Truck className="size-3.5" aria-hidden /> {d.truckPlate}
                      </p>
                    )}
                  </td>
                  <td className="min-w-[10rem] px-2.5 py-3.5">
                    <p className="flex items-start gap-1 text-[#0F172A]">
                      <Sprout className="mt-0.5 size-3.5 shrink-0 text-[#16A34A]" aria-hidden />
                      <span className="max-w-[14rem]">
                        <DeliveryPlots d={d} />
                      </span>
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#64748B]">
                      <MapPin className="size-3.5" aria-hidden /> {d.plantName}
                    </p>
                  </td>
                  <td className="px-2.5 py-3.5 text-right whitespace-nowrap tabular-nums">
                    <span className="font-semibold text-[#0F172A]">{tonFmt.format(d.netWeightTons)}</span> <span className="text-xs text-[#64748B]">ตัน</span>
                    <p className="text-xs text-[#64748B]">× {formatBahtExact(d.pricePerTon)}</p>
                    {y !== null && (
                      <p className="mt-0.5 text-xs text-[#007F5F]" title="ผลผลิตต่อไร่ (ภายใน)">
                        {d.cutRai!.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่ · {y.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ตัน/ไร่
                      </p>
                    )}
                  </td>
                  <td className="px-2.5 py-3.5 text-right text-[15px] font-bold whitespace-nowrap text-[#064E3B] tabular-nums">{formatBahtExact(d.totalAmount)}</td>
                  <td className="px-2.5 py-3.5">
                    <PoCell d={d} onFile={handlers.onFile} />
                  </td>
                  <td className="px-2.5 py-3.5">
                    <PaymentCell d={d} onFile={handlers.onFile} />
                  </td>
                  <td className="py-3 pr-5 pl-3">
                    <ActionButtons d={d} {...handlers} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-10">
            <tr className="bg-[#064E3B] text-white">
              <th scope="row" colSpan={3} className="py-3 pl-5 text-left font-semibold">
                รวม {formatNumber(totals.count)} รายการ (ตามตัวกรอง)
              </th>
              <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                <span className="font-semibold">{tonFmt.format(totals.tons)} ตัน</span>
                {totals.tons > 0 && <p className="text-xs font-normal text-white/75">เฉลี่ย {formatBahtExact(totals.amount / totals.tons)}/ตัน</p>}
              </td>
              <td className="px-3 py-3 text-right font-bold whitespace-nowrap tabular-nums">{formatBahtExact(totals.amount)}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* มือถือ: การ์ด */}
      <ul className="divide-y divide-[#EEF2F1] md:hidden">
        {shown.map((d) => (
          <li key={d.id} data-row={d.id} className={clsx("relative space-y-3 p-4 pl-5", focusId === d.id && "bg-amber-50")}>
            <span className={clsx("absolute top-4 bottom-4 left-0 w-1 rounded-r", d.pay === "ชำระแล้ว" ? "bg-[#16A34A]" : d.pay === "เกินกำหนดชำระ" ? "bg-[#DC2626]" : d.poStatus === "รอหลักฐาน PO" ? "bg-[#F59E0B]" : "bg-[#007F5F]")} aria-hidden />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <a href={`/dn/${d.id}`} target="_blank" rel="noreferrer" className="font-semibold text-[#0F172A]">
                  {d.dnNumber}
                </a>
                <p className="text-xs text-[#64748B]">{formatThaiShortDate(d.deliveryDate)}</p>
              </div>
              <div className="text-right">
                <p className="text-lg leading-tight font-bold whitespace-nowrap text-[#064E3B] tabular-nums">{formatBahtExact(d.totalAmount)}</p>
                <p className="text-xs whitespace-nowrap text-[#64748B] tabular-nums">
                  {tonFmt.format(d.netWeightTons)} ตัน × {formatBahtExact(d.pricePerTon)}
                </p>
              </div>
            </div>
            <div className="space-y-1 text-sm">
              <CustomerName d={d} />
              <div className="flex flex-wrap items-center gap-1">
                <ProductChip product={d.product} />
                <CutByChip cutBy={d.cutBy} />
                {d.truckPlate && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#64748B]">
                    <Truck className="size-3.5" aria-hidden /> {d.truckPlate}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B]">
                <DeliveryPlots d={d} /> · {d.plantName}
                {yieldOf(d) !== null && (
                  <span className="text-[#007F5F]">
                    {" "}
                    · {d.cutRai!.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่ · {yieldOf(d)!.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ตัน/ไร่
                  </span>
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="mb-1 text-[11px] text-[#64748B]">สถานะ PO</p>
                <PoCell d={d} onFile={handlers.onFile} />
              </div>
              <div>
                <p className="mb-1 text-[11px] text-[#64748B]">ชำระเงิน</p>
                <PaymentCell d={d} onFile={handlers.onFile} />
              </div>
            </div>
            <ActionButtons d={d} {...handlers} wrap />
          </li>
        ))}
      </ul>

      {/* แบ่งหน้า */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] px-4 py-3 text-sm text-[#64748B]">
        <p className="tabular-nums">
          แสดง {formatNumber(sorted.length === 0 ? 0 : current * pageSize + 1)}–{formatNumber(Math.min(sorted.length, (current + 1) * pageSize))} จาก {formatNumber(sorted.length)} รายการ
        </p>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5">
            <span className="hidden sm:inline">ต่อหน้า</span>
            <select
              aria-label="จำนวนรายการต่อหน้า"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
              className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2 text-sm text-[#0F172A]"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => setPage(current - 1)} disabled={current === 0} className="grid size-9 place-items-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] enabled:hover:bg-[#F4F7F6] disabled:opacity-40" aria-label="หน้าก่อน">
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <span className="min-w-16 text-center tabular-nums">
            {current + 1} / {pageCount}
          </span>
          <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pageCount - 1} className="grid size-9 place-items-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] enabled:hover:bg-[#F4F7F6] disabled:opacity-40" aria-label="หน้าถัดไป">
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- เซลล์ย่อย ---------- */

function CustomerName({ d }: { d: DeliveryItem }) {
  return (
    <p className="flex items-start gap-1.5 text-[#0F172A]">
      <UserRound className="mt-0.5 size-3.5 shrink-0 text-[#64748B]" aria-hidden />
      <span className="min-w-0">
        {d.customerId ? (
          <Link href={`/customers?focus=${d.customerId}`} className="font-medium hover:text-[#007F5F] hover:underline">
            {d.customerName}
          </Link>
        ) : (
          <span className="font-medium">{d.customerName}</span>
        )}
        {d.customerBranch && <span className="text-xs text-[#64748B]"> · {d.customerBranch}</span>}
      </span>
    </p>
  );
}

const PRODUCT_TONE: Record<string, string> = {
  หญ้าสดสับ: "bg-lime-50 text-lime-800 ring-lime-200",
  หญ้าแห้ง: "bg-amber-50 text-amber-800 ring-amber-200",
  หญ้าหมัก: "bg-teal-50 text-teal-800 ring-teal-200",
};

function ProductChip({ product }: { product: string }) {
  return <span className={clsx("inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset", PRODUCT_TONE[product] ?? "bg-slate-50 text-slate-700 ring-slate-200")}>{product}</span>;
}

function CutByChip({ cutBy }: { cutBy: string | null }) {
  if (!cutBy) return null;
  return (
    <span className="inline-flex rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-orange-700 ring-1 ring-orange-200 ring-inset">
      ตัดโดย{cutBy === "SCG" ? " SCG" : "วิสาหกิจ"}
    </span>
  );
}

function DeliveryPlots({ d }: { d: DeliveryItem }) {
  return (
    <>
      {d.plots.map((p, i) => (
        <span key={p.subPlotId}>
          {i > 0 && ", "}
          <PlotLink id={p.subPlotId} name={p.name} />
          {d.plots.length > 1 && <span className="text-[#64748B]"> ({p.tonsEstimated && "≈ "}{tonFmt.format(p.tons)} ตัน)</span>}
        </span>
      ))}
      {d.plots.some((p) => p.tonsEstimated) && <span className="text-xs text-amber-700"> · ≈ ตันประมาณ</span>}
    </>
  );
}

function PoCell({ d, onFile }: { d: DeliveryItem; onFile: (url: string, caption: string) => void }) {
  return (
    <div className="space-y-1">
      <PoStatusBadge status={d.poStatus} />
      {d.poNumber ? (
        <p className="max-w-[11rem] text-xs text-[#334155]">
          <span className="whitespace-nowrap">{d.poNumber}</span>
          {d.poDocumentUrl && (
            <button type="button" onClick={() => onFile(d.poDocumentUrl as string, `PO ${d.poNumber ?? ""} · ${d.dnNumber}`)} className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-[#007F5F] hover:underline" title="ดูหลักฐาน PO">
              <FileText className="size-3.5" aria-hidden /> ดูหลักฐาน
            </button>
          )}
        </p>
      ) : d.poStatus !== "รอหลักฐาน PO" ? (
        <NoPoNumberBadge />
      ) : null}
    </div>
  );
}

function PaymentCell({ d, onFile }: { d: DeliveryRow; onFile: (url: string, caption: string) => void }) {
  return (
    <div className="space-y-1">
      <PaymentStatusBadge status={d.pay} />
      {d.pay === "ชำระบางส่วน" && <p className="text-xs whitespace-nowrap text-blue-700 tabular-nums">รับแล้ว {formatBahtExact(d.paid)}</p>}
      {(d.pay === "รอชำระเงิน" || d.pay === "เกินกำหนดชำระ" || d.pay === "ชำระบางส่วน") && d.paymentDueDate && (
        <p className={clsx("text-xs whitespace-nowrap", d.pay === "เกินกำหนดชำระ" ? "text-[#DC2626]" : "text-[#64748B]")}>ครบกำหนด {formatThaiShortDate(d.paymentDueDate)}</p>
      )}
      {d.paymentSlipUrl && (
        <button type="button" onClick={() => onFile(d.paymentSlipUrl as string, `สลิปโอนเงิน ${d.dnNumber}`)} className="block text-xs font-medium text-[#007F5F] hover:underline">
          ดูสลิป
        </button>
      )}
    </div>
  );
}

/** ปุ่มไอคอนพร้อม Tooltip */
function IconButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={clsx(
        "group/tip relative grid size-8 shrink-0 place-items-center rounded-lg border bg-white transition",
        danger ? "border-red-200 text-[#DC2626] hover:bg-red-50" : "border-[#E2E8F0] text-[#334155] hover:border-[#007F5F]/40 hover:bg-[#E8F5EE] hover:text-[#007F5F]",
      )}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 rounded-md bg-[#0F172A] px-2 py-1 text-[11px] font-medium whitespace-nowrap text-white opacity-0 shadow-lg transition group-hover/tip:opacity-100 group-focus-visible/tip:opacity-100"
      >
        {label}
      </span>
    </button>
  );
}

export function ActionButtons({ d, canPo, canEdit, isOwner, canRequestDelete, pendingDeleteIds, onFile, onPo, onEdit, onDelete, onRequestDelete, wrap }: RowHandlers & { d: DeliveryItem; wrap?: boolean }) {
  return (
    <div className={clsx("flex items-center gap-1", wrap ? "flex-wrap" : "ml-auto w-[8.5rem] flex-wrap justify-end")}>
      <a
        href={`/dn/${d.id}?print=1`}
        target="_blank"
        rel="noreferrer"
        title="ดาวน์โหลดใบส่งของ (PDF)"
        aria-label={`ดาวน์โหลดใบส่งของ ${d.dnNumber}`}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-semibold text-[#334155] transition hover:border-[#007F5F] hover:text-[#007F5F]"
      >
        <FileText className="size-3.5" aria-hidden /> PDF
      </a>
      {canPo && (
        <button
          type="button"
          onClick={() => onPo(d)}
          title="อัปเดตใบสั่งซื้อ PO / การชำระเงิน"
          aria-label={`อัปเดต PO ${d.dnNumber}`}
          className="inline-flex h-8 items-center rounded-lg bg-[#007F5F] px-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#064E3B]"
        >
          PO
        </button>
      )}
      {d.ticketUrl && (
        <IconButton
          label={d.ticketUrl2 ? "ดูใบชั่งน้ำหนัก ใบที่ 1" : "ดูหลักฐานการชั่งน้ำหนัก"}
          onClick={() => onFile(d.ticketUrl as string, `ใบชั่ง${d.ticketUrl2 ? " ใบที่ 1" : ""} ${d.dnNumber}`)}
        >
          <Scale className="size-4" aria-hidden />
          {d.ticketUrl2 && <span className="absolute right-0.5 bottom-0 text-[10px] leading-none font-bold">1</span>}
        </IconButton>
      )}
      {d.ticketUrl2 && (
        <IconButton label="ดูใบชั่งน้ำหนัก ใบที่ 2" onClick={() => onFile(d.ticketUrl2 as string, `ใบชั่ง ใบที่ 2 ${d.dnNumber}`)}>
          <Scale className="size-4" aria-hidden />
          <span className="absolute right-0.5 bottom-0 text-[10px] leading-none font-bold">2</span>
        </IconButton>
      )}
      {canEdit && (
        <IconButton label="แก้ไข" onClick={() => onEdit(d)}>
          <Pencil className="size-4" aria-hidden />
        </IconButton>
      )}
      {isOwner && (
        <IconButton label={pendingDeleteIds.has(d.id) ? "ลบ (มีคำขอลบรออนุมัติ)" : "ลบ"} onClick={() => onDelete(d)} danger>
          <Trash2 className="size-4" aria-hidden />
        </IconButton>
      )}
      {!isOwner && pendingDeleteIds.has(d.id) && (
        <span className="inline-flex h-8 items-center rounded-lg bg-amber-100 px-2 text-[11px] font-semibold text-amber-800">รออนุมัติลบ</span>
      )}
      {!isOwner && canRequestDelete && !pendingDeleteIds.has(d.id) && (
        <IconButton label="ขออนุมัติลบ" onClick={() => onRequestDelete(d)}>
          <Trash2 className="size-4 text-amber-600" aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
