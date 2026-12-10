import Link from "next/link";
import type { PlotGroupOverview } from "@/lib/dashboard-overview";
import { formatBaht, formatNumber, formatPercent, formatTonNumber } from "@/lib/format";

const STAGE_LABELS = ["เตรียมดิน", "เพาะปลูก", "บำรุงรักษา", "เก็บเกี่ยว", "ขนส่งส่งมอบ"];

/** Step 25 — main plots of one พื้นที่ (A1, A2 …), each opens the plot page. */
export function PlotGroupGrid({ groups, showProfit }: { groups: PlotGroupOverview[]; showProfit: boolean }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {groups.map((g) => (
        <li key={g.key}>
          <Link
            href={g.href}
            className="block rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-300 hover:shadow-md"
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="truncate font-semibold text-slate-900">{g.label}</p>
              <p className="text-lg font-semibold tabular-nums text-emerald-800">{formatPercent(g.progress)}</p>
            </div>
            <p className="text-xs text-slate-500">
              {g.plotCount > 1 ? `${g.plotCount} แปลงย่อย · ` : ""}
              {formatNumber(g.areaRai)} ไร่
            </p>
            <div className="mt-2 flex gap-0.5" aria-label="ความคืบหน้า 5 ขั้นตอน">
              {g.stages.map((v, i) => (
                <div key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100" title={`${STAGE_LABELS[i]} ${formatPercent(v)}`}>
                  <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, v)}%` }} />
                </div>
              ))}
            </div>
            <p className="mt-2 flex justify-between text-[11px] tabular-nums text-slate-500">
              <span>{formatTonNumber(g.deliveredTons)} ตัน</span>
              <span>ต้นทุน {formatBaht(g.totalCost)}</span>
              {showProfit && <span>รายได้ {formatBaht(g.actualRevenue)}</span>}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
