"use client";

import { GROWTH_CLASSES, GROWTH_COLOR, breakdownTotal, type ClassBreakdown, type GrowthClass } from "@/lib/growth";
import { formatRai } from "@/lib/geo";

/** Stacked bar + one row per class with rai and %, like the plot-condition map legend. */
export function GrowthBreakdown({
  breakdown,
  labels,
}: {
  breakdown: ClassBreakdown;
  labels: Record<GrowthClass, string>;
}) {
  const total = breakdownTotal(breakdown);
  return (
    <div className="space-y-2">
      <MiniBar breakdown={breakdown} className="h-3" />
      <ul className="space-y-1 text-sm">
        {GROWTH_CLASSES.map((c) => (
          <li key={c} className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: GROWTH_COLOR[c] }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-slate-700">{labels[c]}</span>
            <span className="tabular-nums text-slate-900">{formatRai(breakdown[c])} ไร่</span>
            <span className="w-14 text-right tabular-nums text-slate-500">
              {total ? ((breakdown[c] / total) * 100).toFixed(1) : "0.0"}%
            </span>
          </li>
        ))}
      </ul>
      <p className="text-right text-xs text-slate-500">พื้นที่รวม {formatRai(total)} ไร่</p>
    </div>
  );
}

export function MiniBar({ breakdown, className = "h-1.5" }: { breakdown: ClassBreakdown; className?: string }) {
  const total = breakdownTotal(breakdown);
  if (!total) return null;
  return (
    <div className={`flex w-full overflow-hidden rounded-full bg-slate-100 ${className}`} aria-hidden>
      {GROWTH_CLASSES.map((c) =>
        breakdown[c] > 0 ? (
          <span key={c} style={{ width: `${(breakdown[c] / total) * 100}%`, backgroundColor: GROWTH_COLOR[c] }} />
        ) : null,
      )}
    </div>
  );
}

export function GrowthLegend({ labels }: { labels: Record<GrowthClass, string> }) {
  return (
    <>
      {GROWTH_CLASSES.map((c) => (
        <span key={c} className="flex items-center gap-1">
          <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: GROWTH_COLOR[c] }} aria-hidden />
          {labels[c]}
        </span>
      ))}
    </>
  );
}
