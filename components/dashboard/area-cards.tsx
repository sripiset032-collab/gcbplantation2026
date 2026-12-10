import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, Layers, MapPin } from "lucide-react";
import type { PlantCardData } from "@/lib/dashboard";
import { formatBaht, formatNumber, formatPercent, formatTonNumber } from "@/lib/format";
import { ProgressRing } from "@/components/dashboard/progress-ring";

const SHORT = ["เตรียมดิน", "ปลูก", "บำรุง", "เก็บเกี่ยว", "ส่งมอบ"];

/** Step 25 — one card per พื้นที่ (Plant). Click → /dashboard/area/<code> for plot detail. */
export function AreaCards({ plants, showProfit }: { plants: PlantCardData[]; showProfit: boolean }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {plants.map((p) => (
        <Link
          key={p.plantId}
          href={`/dashboard/area/${encodeURIComponent(p.code)}`}
          className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          <div className="flex items-start gap-4">
            <ProgressRing value={p.overallPercent} size={92} stroke={9} />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold text-slate-900">{p.name}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                {p.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden /> {p.location}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Layers className="size-3.5" aria-hidden /> {formatNumber(p.areaRai)} ไร่ · {p.subPlotCount} แปลง
                </span>
              </p>
              <dl className={clsx("mt-3 grid gap-2 text-xs", showProfit ? "grid-cols-3" : "grid-cols-2")}>
                <div>
                  <dt className="text-slate-500">รายได้</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{formatBaht(p.actualRevenue)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">ต้นทุน</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{formatBaht(p.totalCost)}</dd>
                </div>
                {showProfit && p.netProfit !== null && (
                  <div>
                    <dt className="text-slate-500">กำไร</dt>
                    <dd className={clsx("font-semibold tabular-nums", p.netProfit < 0 ? "text-rose-700" : "text-emerald-700")}>
                      {formatBaht(p.netProfit)}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          <ul className="mt-4 grid grid-cols-5 gap-2" aria-label={`ความคืบหน้าแต่ละขั้นตอน ${p.name}`}>
            {p.stages.map((s) => (
              <li key={s.index} className="min-w-0" title={`${s.name}: ${formatNumber(s.doneRai)} / ${formatNumber(s.totalRai)} ไร่`}>
                <div className="relative h-14 overflow-hidden rounded-lg bg-slate-100">
                  <div
                    className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1f5a2e] to-emerald-400"
                    style={{ height: `${Math.min(100, s.donePercent)}%` }}
                  />
                </div>
                <p className="mt-1 truncate text-center text-[11px] text-slate-500">{SHORT[s.index] ?? s.name}</p>
                <p className="text-center text-xs font-semibold tabular-nums text-slate-800">{formatPercent(s.donePercent)}</p>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span className="tabular-nums">ส่งมอบ {formatTonNumber(p.deliveredTons)} ตัน</span>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 group-hover:underline">
              ดูรายละเอียดรายแปลง <ArrowRight className="size-3.5" aria-hidden />
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
