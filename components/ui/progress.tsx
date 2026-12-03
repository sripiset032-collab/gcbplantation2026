import clsx from "clsx";
import { formatPercent } from "@/lib/format";

const clamp = (v: number) => Math.max(0, Math.min(100, v));

export function ProgressBar({
  value,
  tone = "emerald",
  className,
  label,
}: {
  value: number;
  tone?: "emerald" | "sky" | "amber" | "rose";
  className?: string;
  label: string;
}) {
  const fill = {
    emerald: "bg-emerald-500",
    sky: "bg-sky-500",
    amber: "bg-amber-500",
    rose: "bg-rose-500",
  }[tone];

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamp(value))}
      className={clsx("h-2 w-full overflow-hidden rounded-full bg-slate-100", className)}
    >
      <div className={clsx("h-full rounded-full transition-all", fill)} style={{ width: `${clamp(value)}%` }} />
    </div>
  );
}

/** Actual (green) vs Planned (blue) progress */
export function DualProgress({
  actual,
  plan,
  showLabels = true,
}: {
  actual: number;
  plan: number;
  showLabels?: boolean;
}) {
  return (
    <div className="min-w-32 space-y-1">
      <div className="flex items-center gap-2">
        <ProgressBar value={actual} tone="emerald" label="ความคืบหน้าจริง" />
        {showLabels && (
          <span className="w-12 shrink-0 text-right text-xs font-medium tabular-nums text-emerald-700">
            {formatPercent(actual)}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <ProgressBar value={plan} tone="sky" className="h-1.5" label="ความคืบหน้าตามแผน" />
        {showLabels && (
          <span className="w-12 shrink-0 text-right text-xs tabular-nums text-sky-700">
            {formatPercent(plan)}
          </span>
        )}
      </div>
    </div>
  );
}

export function ProgressLegend() {
  return (
    <div className="flex items-center gap-4 text-xs text-slate-500">
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-4 rounded-full bg-emerald-500" aria-hidden /> จริง
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-4 rounded-full bg-sky-500" aria-hidden /> แผน
      </span>
    </div>
  );
}
