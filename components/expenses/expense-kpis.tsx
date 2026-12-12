"use client";

import clsx from "clsx";
import { Building2, ClipboardClock, ClipboardCheck, Settings, Sprout, Wallet, type LucideIcon } from "lucide-react";
import type { BillStatus, Dimension, KpiSummary } from "@/lib/expense-dashboard";
import { formatBaht, formatNumber } from "@/lib/format";

type Tone = "emerald" | "orange" | "green" | "blue" | "purple" | "lime";

const TONE: Record<Tone, { icon: string; value: string; ring: string; bg: string }> = {
  emerald: { icon: "bg-gradient-to-br from-[#16A34A] to-[#007D60] text-white shadow-[0_6px_14px_-6px_rgba(0,125,96,0.7)]", value: "text-[#0F172A]", ring: "ring-[#007D60]", bg: "from-white to-[#F0FAF4]" },
  orange: { icon: "bg-amber-50 text-[#F59E0B] ring-1 ring-amber-200", value: "text-[#EA8A0B]", ring: "ring-[#F59E0B]", bg: "from-white to-[#FFF8EB]" },
  green: { icon: "bg-emerald-50 text-[#16A34A] ring-1 ring-emerald-200", value: "text-[#15803D]", ring: "ring-[#16A34A]", bg: "from-white to-[#F2FBF4]" },
  blue: { icon: "bg-sky-50 text-[#0284C7] ring-1 ring-sky-200", value: "text-[#0369A1]", ring: "ring-[#0284C7]", bg: "from-white to-[#F0F8FD]" },
  purple: { icon: "bg-violet-50 text-[#7C3AED] ring-1 ring-violet-200", value: "text-[#6D28D9]", ring: "ring-[#7C3AED]", bg: "from-white to-[#F7F3FF]" },
  lime: { icon: "bg-lime-50 text-[#4D7C0F] ring-1 ring-lime-200", value: "text-[#166534]", ring: "ring-[#84CC16]", bg: "from-white to-[#F6FBEA]" },
};

function Card({
  icon: Icon,
  title,
  value,
  sub,
  tone,
  active,
  onClick,
  big,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  sub: string;
  tone: Tone;
  active: boolean;
  onClick: () => void;
  big?: boolean;
}) {
  const t = TONE[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        "group relative flex min-w-0 items-center gap-2.5 overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-gradient-to-br px-3 py-3 sm:gap-3 sm:px-3.5 sm:py-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-10px_rgba(15,23,42,0.18)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-10px_rgba(15,23,42,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007D60]",
        t.bg,
        active && clsx("ring-2", t.ring),
      )}
    >
      {/* ใบหญ้าตกแต่งมุมขวาล่าง */}
      <svg className="pointer-events-none absolute -right-1 -bottom-1 h-12 w-20 opacity-25" viewBox="0 0 80 48" aria-hidden>
        <path d="M60 48 C58 30 62 16 74 2 C66 18 64 32 66 48Z" fill="#84CC16" />
        <path d="M50 48 C46 34 40 24 28 16 C42 22 50 32 56 48Z" fill="#16A34A" />
        <path d="M68 48 C70 36 76 28 80 24 L80 48Z" fill="#16A34A" />
      </svg>
      <span className={clsx("relative grid shrink-0 place-items-center rounded-full", big ? "size-10 sm:size-14" : "size-9 sm:size-12", t.icon)}>
        <Icon className={big ? "size-5 sm:size-7" : "size-[18px] sm:size-6"} aria-hidden />
      </span>
      <span className="relative min-w-0">
        <span className="block text-[12px] leading-tight font-semibold text-[#334155] sm:truncate sm:text-[13px]">{title}</span>
        <span className={clsx("mt-0.5 block truncate leading-tight font-bold tracking-tight tabular-nums", big ? "text-[19px] sm:text-[24px] 2xl:text-[27px]" : "text-[18px] sm:text-[21px] 2xl:text-[23px]", t.value)}>{value}</span>
        <span className="mt-0.5 block text-[11px] leading-tight text-[#64748B] sm:truncate sm:text-xs">{sub}</span>
      </span>
    </button>
  );
}

const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toLocaleString("th-TH", { maximumFractionDigits: 1 })}%` : "N/A");

export function ExpenseKpis({
  k,
  kpi,
  dimension,
  onKpi,
  onDimension,
}: {
  k: KpiSummary;
  kpi: "" | BillStatus;
  dimension: Dimension;
  onKpi: (v: "" | BillStatus) => void;
  onDimension: (v: Dimension) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
      <Card
        big
        icon={Wallet}
        tone="emerald"
        title="ค่าใช้จ่ายทั้งหมด"
        value={formatBaht(k.total)}
        sub={`${formatNumber(k.count)} รายการ`}
        active={!kpi && dimension === "all"}
        onClick={() => {
          onKpi("");
          onDimension("all");
        }}
      />
      <Card
        icon={ClipboardClock}
        tone="orange"
        title="รอยืนยันบิล"
        value={formatBaht(k.pending)}
        sub={`${formatNumber(k.pendingCount)} รายการ (${pct(k.pending, k.total)})`}
        active={kpi === "pending"}
        onClick={() => onKpi(kpi === "pending" ? "" : "pending")}
      />
      <Card
        icon={ClipboardCheck}
        tone="green"
        title="ยืนยันแล้ว"
        value={formatBaht(k.verified)}
        sub={`${formatNumber(k.verifiedCount)} รายการ (${pct(k.verified, k.total)})`}
        active={kpi === "verified"}
        onClick={() => onKpi(kpi === "verified" ? "" : "verified")}
      />
      <Card
        icon={Settings}
        tone="blue"
        title="อัตโนมัติจากการขาย"
        value={formatBaht(k.auto)}
        sub={`${formatNumber(k.autoCount)} รายการ`}
        active={kpi === "auto"}
        onClick={() => onKpi(kpi === "auto" ? "" : "auto")}
      />
      <Card
        icon={Building2}
        tone="purple"
        title="ค่าใช้จ่ายส่วนกลาง Plant"
        value={formatBaht(k.overhead)}
        sub={`${pct(k.overhead, k.total)} ของทั้งหมด`}
        active={dimension === "overhead"}
        onClick={() => onDimension(dimension === "overhead" ? "all" : "overhead")}
      />
      <Card
        icon={Sprout}
        tone="lime"
        title="ค่าใช้จ่ายแปลงย่อย"
        value={formatBaht(k.plot)}
        sub={`${pct(k.plot, k.total)} ของทั้งหมด`}
        active={dimension === "plot"}
        onClick={() => onDimension(dimension === "plot" ? "all" : "plot")}
      />
    </div>
  );
}
