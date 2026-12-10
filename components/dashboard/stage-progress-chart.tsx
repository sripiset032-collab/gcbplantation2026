import { Hammer, Leaf, Sprout, Tractor, Truck, type LucideIcon } from "lucide-react";
import type { StageOverview } from "@/lib/dashboard-overview";
import { formatNumber, formatPercent } from "@/lib/format";
import { ProgressRing } from "@/components/dashboard/progress-ring";

const ICONS: LucideIcon[] = [Tractor, Sprout, Leaf, Hammer, Truck];

/**
 * Step 25 — one chart for the whole farm: how many ไร่ of the total area have
 * finished each activity stage. Bar = done, tick = plan.
 */
export function StageProgressChart({ stages, compact = false }: { stages: StageOverview[]; compact?: boolean }) {
  const totalRai = stages[0]?.totalRai ?? 0;
  const plotCount = stages[0]?.plotCount ?? 0;
  const overall = stages.length ? stages.reduce((a, s) => a + s.donePercent, 0) / stages.length : 0;
  const overallPlan = stages.length ? stages.reduce((a, s) => a + s.planPercent, 0) / stages.length : 0;
  const diff = overall - overallPlan;

  return (
    <div className={compact ? "space-y-5" : "grid items-center gap-8 lg:grid-cols-[220px_1fr]"}>
      {!compact && (
        <div className="flex flex-col items-center gap-3 text-center">
          <ProgressRing value={overall} size={168} stroke={14} sub="ความคืบหน้ารวม" />
          <div className="text-sm text-slate-500">
            พื้นที่รวม <span className="font-semibold tabular-nums text-slate-800">{formatNumber(totalRai)} ไร่</span>
            <br />
            {formatNumber(plotCount)} แปลงย่อย
          </div>
          <span
            className={
              diff < 0
                ? "rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700"
                : "rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800"
            }
          >
            {diff < 0 ? "▼ ช้ากว่าแผน " : "▲ เร็วกว่าแผน "}
            {formatPercent(Math.abs(diff))}
          </span>
        </div>
      )}

      <div className="space-y-1">
        <div className="mb-3 flex flex-wrap items-center justify-end gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full bg-gradient-to-r from-emerald-400 to-[#1f5a2e]" aria-hidden />
            ทำแล้ว (ไร่)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-0.5 rounded bg-slate-800" aria-hidden />
            ตามแผน
          </span>
        </div>
        <ul className="divide-y divide-slate-100">
          {stages.map((s) => {
            const Icon = ICONS[s.index] ?? Leaf;
            const done = Math.max(0, Math.min(100, s.donePercent));
            const plan = Math.max(0, Math.min(100, s.planPercent));
            return (
              <li key={s.index} className="group relative py-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-medium text-slate-900">
                        {s.index + 1}. {s.name}
                      </p>
                      <p className="text-right tabular-nums">
                        <span className="text-lg font-semibold text-slate-900">{formatPercent(done)}</span>
                      </p>
                    </div>
                    <div className="relative mt-1.5 h-3.5 rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-[#1f5a2e] transition-[width]"
                        style={{ width: `${done}%`, minWidth: done > 0 ? 6 : 0 }}
                      />
                      {plan > 0 && (
                        <span
                          className="absolute -top-1 h-5.5 w-0.5 rounded bg-slate-800 ring-2 ring-white"
                          style={{ left: `calc(${plan}% - 1px)` }}
                          aria-hidden
                        />
                      )}
                    </div>
                    <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-slate-500">
                      <span className="tabular-nums">
                        <span className="font-medium text-slate-700">{formatNumber(s.doneRai)}</span> / {formatNumber(s.totalRai)} ไร่
                        {plan > 0 && <> · แผน {formatNumber(s.planRai)} ไร่</>}
                      </span>
                      <span className="tabular-nums">
                        เสร็จ {s.plotsDone} · กำลังทำ {s.plotsStarted} จาก {s.plotCount} แปลง
                      </span>
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
