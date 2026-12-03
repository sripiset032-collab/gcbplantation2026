import clsx from "clsx";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";

export function VarianceBadge({ percent, label }: { percent: number; label: string }) {
  const ahead = percent > 0;
  const behind = percent < 0;
  const Icon = ahead ? TrendingUp : behind ? TrendingDown : Minus;

  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        ahead && "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
        behind && "bg-rose-50 text-rose-700 ring-rose-600/20",
        !ahead && !behind && "bg-slate-50 text-slate-600 ring-slate-500/20",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
