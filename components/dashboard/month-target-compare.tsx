import Link from "next/link";
import clsx from "clsx";
import type { MonthCompare, ProductCompareRow } from "@/lib/sales-targets";
import { formatBaht, formatPercent, formatTonNumber, percentOf } from "@/lib/format";

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

export function monthLabel(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${Number(month.slice(0, 4)) + 543}`;
}

function Pair({ actual, target, fmt }: { actual: number; target: number; fmt: (v: number) => string }) {
  const p = target > 0 ? percentOf(actual, target) : null;
  return (
    <div className="min-w-0">
      <p className="font-semibold tabular-nums text-slate-900">{fmt(actual)}</p>
      <p className="text-[11px] tabular-nums text-slate-500">
        เป้า {target > 0 ? fmt(target) : "—"}
        {p !== null && (
          <span className={clsx("ml-1 font-semibold", p >= 100 ? "text-emerald-700" : p >= 70 ? "text-amber-700" : "text-rose-700")}>
            {formatPercent(p)}
          </span>
        )}
      </p>
      {p !== null && (
        <div className="mt-1 h-1 rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, p)}%` }} />
        </div>
      )}
    </div>
  );
}

function Row({ r, bold }: { r: ProductCompareRow; bold?: boolean }) {
  return (
    <tr className={clsx("align-top", bold && "bg-slate-50/80")}>
      <td className={clsx("px-5 py-3", bold ? "font-semibold text-slate-900" : "text-slate-800")}>{r.product}</td>
      <td className="px-3 py-3"><Pair actual={r.actualTons} target={r.targetTons} fmt={(v) => `${formatTonNumber(v)} ตัน`} /></td>
      <td className="px-3 py-3"><Pair actual={r.actualAmount} target={r.targetAmount} fmt={formatBaht} /></td>
      <td className="px-3 py-3 tabular-nums">
        <p className="font-semibold text-slate-900">{formatBaht(r.cost)}</p>
        {r.actualTons > 0 && <p className="text-[11px] text-slate-500">{formatBaht(r.cost / r.actualTons)} / ตัน</p>}
      </td>
      <td className="px-5 py-3 text-right tabular-nums">
        <p className="font-semibold text-slate-900">{r.avgPrice === null ? "—" : formatBaht(r.avgPrice)}</p>
        <p className="text-[11px] text-slate-500">แผน {r.targetPrice === null ? "—" : formatBaht(r.targetPrice)}</p>
      </td>
    </tr>
  );
}

/** Step 25b — overview card: this month's plan vs actual per product. */
export function MonthTargetCompare({ data, canOpenPlan }: { data: MonthCompare; canOpenPlan: boolean }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">เป้าเทียบจริง เดือน{monthLabel(data.month)}</h2>
          <p className="mt-0.5 text-sm text-slate-500">ตัน · รายได้ · ต้นทุน · ราคาขายเฉลี่ย แยกตามสินค้า</p>
        </div>
        {canOpenPlan && (
          <Link href="/targets" className="text-sm font-medium text-emerald-700 hover:underline">
            ดูแผนเป้าทั้งปี →
          </Link>
        )}
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="px-5 py-2 font-medium">สินค้า</th>
              <th className="px-3 py-2 font-medium">ตัน (จริง / เป้า)</th>
              <th className="px-3 py-2 font-medium">รายได้ (จริง / เป้า)</th>
              <th className="px-3 py-2 font-medium">ต้นทุน*</th>
              <th className="px-5 py-2 text-right font-medium">ราคาขายเฉลี่ย บาท/ตัน</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.rows.map((r) => <Row key={r.product} r={r} />)}
            <Row r={data.total} bold />
          </tbody>
        </table>
      </div>
      <p className="px-5 pb-4 pt-2 text-[11px] text-slate-400">
        * ต้นทุนรวมของเดือนนี้ (ทุกหมวด) แบ่งให้แต่ละสินค้าตามสัดส่วนตันที่ขายได้
        {!data.hasTargets && " · เดือนนี้ยังไม่ได้ตั้งเป้า"}
      </p>
    </section>
  );
}
