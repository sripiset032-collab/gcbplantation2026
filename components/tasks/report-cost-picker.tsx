"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Fuel, LoaderCircle, Receipt } from "lucide-react";
import { getReportCostOptions } from "@/app/(app)/tasks/report-actions";
import { formatThaiShortDate } from "@/lib/format";
import { baht, type CostBill, type CostDraw } from "@/lib/task-costs";

/**
 * Step 35: link bills already recorded in "บันทึกค่าใช้จ่าย" to this report (no money typed twice)
 * and show fuel drawn from the gallon stock for these plots on the work date (automatic).
 */
export function ReportCostPicker({
  subPlots,
  date,
  value,
  onChange,
  disabledReason,
}: {
  subPlots: { id: string; name: string }[];
  date: string;
  value: string[];
  onChange: (ids: string[]) => void;
  /** e.g. cut work: the money is tied at the delivery instead */
  disabledReason?: string;
}) {
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; error: string } | { status: "ok"; bills: CostBill[]; draws: CostDraw[]; linksReady: boolean }
  >({ status: "loading" });
  const [showAll, setShowAll] = useState(false);
  const ids = subPlots.map((s) => s.id).join(",");

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    getReportCostOptions({ sub_plot_ids: ids ? ids.split(",") : [], date })
      .then((r) => alive && setState(r.ok ? { status: "ok", bills: r.bills, draws: r.draws, linksReady: r.linksReady } : { status: "error", error: r.error }))
      .catch(() => alive && setState({ status: "error", error: "โหลดรายการค่าใช้จ่ายไม่สำเร็จ" }));
    return () => {
      alive = false;
    };
  }, [ids, date]);

  const name = useMemo(() => new Map(subPlots.map((s) => [s.id, s.name])), [subPlots]);
  const mine = useMemo(() => new Set(subPlots.map((s) => s.id)), [subPlots]);
  const chosen = new Set(value);

  const bills = state.status === "ok" ? state.bills : [];
  // Bills of these plots (or common) within 7 days first; "ดูทั้งหมด" = ±30 days of the Plant
  const near = (b: CostBill) => Math.abs(Date.parse(b.date) - Date.parse(date)) <= 7 * 86_400_000 && (!b.subPlotId || mine.has(b.subPlotId));
  const list = bills.filter((b) => chosen.has(b.id) || showAll || near(b));
  const linkedTotal = bills.filter((b) => chosen.has(b.id)).reduce((s, b) => s + b.amount, 0);
  const draws = state.status === "ok" ? state.draws : [];
  const drawTotal = draws.reduce((s, d) => s + d.baht, 0);

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Receipt className="size-4 text-emerald-700" aria-hidden /> ต้นทุนงานนี้ (ดึงจากบันทึกค่าใช้จ่าย)
        </h3>
        <span className="text-sm font-semibold text-slate-900 tabular-nums">{value.length || drawTotal ? baht(linkedTotal + drawTotal) : "N/A"}</span>
      </div>

      {disabledReason ? (
        <p className="text-xs text-slate-500">{disabledReason}</p>
      ) : state.status === "loading" ? (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> กำลังโหลดบิล…
        </p>
      ) : state.status === "error" ? (
        <p className="text-xs text-rose-600">{state.error}</p>
      ) : !state.linksReady ? (
        <p className="text-xs text-slate-500">ยังไม่ได้รัน SQL step 29b จึงยังผูกบิลไม่ได้</p>
      ) : (
        <>
          {list.length === 0 ? (
            <p className="text-xs text-slate-500">ไม่พบบิลของแปลงเหล่านี้ใน 7 วันรอบวันที่ทำงาน · บันทึกบิลที่หน้า “บันทึกค่าใช้จ่าย” ก่อน แล้วค่อยกลับมาผูก</p>
          ) : (
            <ul className="max-h-52 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-1.5">
              {list.map((b) => {
                const on = chosen.has(b.id);
                const taken = Boolean(b.linkedGroup) && !on;
                return (
                  <li key={b.id}>
                    <label className={clsx("flex items-center gap-2 rounded-md px-2 py-1.5 text-sm", taken ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-white", on && "bg-emerald-100 text-emerald-900")}>
                      <input type="checkbox" className="size-4 accent-emerald-700" checked={on} disabled={taken} onChange={() => onChange(on ? value.filter((i) => i !== b.id) : [...value, b.id])} />
                      <span className="w-16 shrink-0 text-xs text-slate-500 tabular-nums">{formatThaiShortDate(b.date)}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {b.category}
                        <span className="text-xs text-slate-500"> · {b.subPlotId ? (name.get(b.subPlotId) ?? "แปลงอื่น") : "ส่วนกลาง"}</span>
                        {b.note && <span className="text-xs text-slate-500"> · {b.note}</span>}
                        {taken && <span className="text-xs text-slate-500"> · ผูกกับกิจกรรมอื่นแล้ว</span>}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">{baht(b.amount)}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {bills.length > list.length && (
            <button type="button" className="text-xs font-medium text-sky-700 hover:underline" onClick={() => setShowAll(true)}>
              ดูบิลทั้งหมดของ Plant ±30 วัน ({bills.length} บิล)
            </button>
          )}
        </>
      )}

      {draws.length > 0 && (
        <div className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          <p className="flex items-center gap-1 font-medium">
            <Fuel className="size-3.5" aria-hidden /> น้ำมันที่เบิกจากสต็อกวันนี้ (นับให้อัตโนมัติ) {baht(drawTotal)}
          </p>
          {draws.map((d, i) => (
            <p key={i} className="text-amber-800">
              {name.get(d.subPlotId) ?? ""} · {d.machine}
              {d.purpose ? ` · ${d.purpose}` : ""} · {d.liters.toLocaleString("th-TH")} ลิตร · {baht(d.baht)}
            </p>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-500">1 บิลผูกได้ 1 กิจกรรม ไม่นับเงินซ้ำ · ค่าน้ำมันที่เบิกจากแกลลอนดึงตามแปลง + วันที่ให้เอง</p>
    </section>
  );
}
