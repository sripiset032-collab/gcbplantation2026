"use client";

import clsx from "clsx";
import { CalendarDays, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { PO_STATUSES, PRODUCTS } from "@/lib/constants";
import { DATE_PRESETS, PAYMENT_STATUSES, type DatePreset } from "@/lib/delivery-status";
import { formatNumber } from "@/lib/format";

export interface DeliveryFilters {
  search: string;
  po: string;
  payment: string;
  plant: string;
  subPlot: string;
  /** customer id, or "name:<ชื่อ>" for rows without a customer record */
  customer: string;
  product: string;
  preset: DatePreset;
  from: string;
  to: string;
  /** จากศูนย์แจ้งเตือน: "no_ticket" | "incomplete" */
  flag: string;
}

export const FLAG_LABELS: Record<string, string> = { no_ticket: "ไม่มีหลักฐานการชั่งน้ำหนัก", incomplete: "ข้อมูลไม่ครบ" };

export const EMPTY_FILTERS: DeliveryFilters = {
  search: "",
  po: "",
  payment: "",
  plant: "",
  subPlot: "",
  customer: "",
  product: "",
  preset: "",
  from: "",
  to: "",
  flag: "",
};

const control =
  "block h-10 w-full min-w-0 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none transition focus:border-[#007F5F] focus:ring-4 focus:ring-[#007F5F]/10";

export function FilterPanel({
  value,
  onChange,
  onPreset,
  onClear,
  active,
  resultCount,
  totalCount,
  plants,
  subPlots,
  customers,
}: {
  value: DeliveryFilters;
  onChange: (patch: Partial<DeliveryFilters>) => void;
  onPreset: (preset: DatePreset) => void;
  onClear: () => void;
  active: boolean;
  resultCount: number;
  totalCount: number;
  plants: { id: string; name: string }[];
  subPlots: { id: string; label: string }[];
  customers: { key: string; name: string }[];
}) {
  return (
    <section aria-label="ค้นหาและตัวกรอง" className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-12">
        <label className="relative col-span-2 lg:col-span-6">
          <span className="sr-only">ค้นหา</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" aria-hidden />
          <input
            value={value.search}
            onChange={(e) => onChange({ search: e.target.value })}
            placeholder="ค้นหาเลขที่ DN / ลูกค้า / ทะเบียนรถ / เลขที่ PO"
            className={clsx(control, "bg-[#F4F7F6] pl-9")}
          />
        </label>
        <select aria-label="กรองสถานะ PO" value={value.po} onChange={(e) => onChange({ po: e.target.value })} className={clsx(control, "lg:col-span-3")}>
          <option value="">ทุกสถานะ PO</option>
          {PO_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="__no_po_number">ไม่มีเลขที่ PO</option>
        </select>
        <select aria-label="กรองสถานะชำระเงิน" value={value.payment} onChange={(e) => onChange({ payment: e.target.value })} className={clsx(control, "lg:col-span-3")}>
          <option value="">ทุกสถานะชำระเงิน</option>
          {PAYMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="__unpaid">ค้างชำระทั้งหมด</option>
        </select>

        {plants.length > 1 && (
          <select aria-label="กรอง Plant" value={value.plant} onChange={(e) => onChange({ plant: e.target.value, subPlot: "" })} className={clsx(control, "lg:col-span-3")}>
            <option value="">ทุก Plant</option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <select aria-label="กรองแปลงย่อย" value={value.subPlot} onChange={(e) => onChange({ subPlot: e.target.value })} className={clsx(control, plants.length > 1 ? "lg:col-span-3" : "lg:col-span-4")}>
          <option value="">ทุกแปลงย่อย</option>
          {subPlots.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <select aria-label="กรองลูกค้า" value={value.customer} onChange={(e) => onChange({ customer: e.target.value })} className={clsx(control, plants.length > 1 ? "lg:col-span-3" : "lg:col-span-4")}>
          <option value="">ทุกลูกค้า</option>
          {customers.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label="กรองประเภทสินค้า" value={value.product} onChange={(e) => onChange({ product: e.target.value })} className={clsx(control, plants.length > 1 ? "lg:col-span-3" : "lg:col-span-4")}>
          <option value="">ทุกประเภทสินค้า</option>
          {PRODUCTS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
        <CalendarDays className="size-4 shrink-0 text-[#64748B]" aria-hidden />
        <div role="group" aria-label="ช่วงเวลา" className="flex flex-wrap gap-1.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key || "all"}
              type="button"
              onClick={() => onPreset(p.key)}
              aria-pressed={value.preset === p.key}
              className={clsx(
                "rounded-full px-3 py-1.5 text-xs font-medium transition",
                value.preset === p.key ? "bg-[#007F5F] text-white shadow-sm" : "bg-[#F4F7F6] text-[#334155] hover:bg-[#E8F5EE] hover:text-[#064E3B]",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-[#64748B] sm:flex-none">
            <span className="shrink-0">ตั้งแต่</span>
            <input type="date" aria-label="ตั้งแต่วันที่" value={value.from} onChange={(e) => onChange({ from: e.target.value, preset: "custom" })} className={clsx(control, "h-9 sm:w-40")} />
          </label>
          <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-[#64748B] sm:flex-none">
            <span className="shrink-0">ถึง</span>
            <input type="date" aria-label="ถึงวันที่" value={value.to} onChange={(e) => onChange({ to: e.target.value, preset: "custom" })} className={clsx(control, "h-9 sm:w-40")} />
          </label>
        </div>
        {value.flag && (
          <button type="button" onClick={() => onChange({ flag: "" })} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">
            {FLAG_LABELS[value.flag] ?? value.flag} ✕
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <p className="inline-flex items-center gap-1.5 text-sm text-[#64748B]" aria-live="polite">
            <SlidersHorizontal className="size-4" aria-hidden />
            พบ <strong className="font-semibold text-[#0F172A] tabular-nums">{formatNumber(resultCount)}</strong>
            {active && <span className="tabular-nums">จาก {formatNumber(totalCount)}</span>} รายการ
          </p>
          {active && (
            <button type="button" onClick={onClear} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-[#007F5F] hover:bg-[#E8F5EE]">
              <RotateCcw className="size-3.5" aria-hidden /> ล้างตัวกรอง
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
