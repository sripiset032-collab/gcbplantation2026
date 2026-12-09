import clsx from "clsx";
import { CalendarClock, CircleCheck, Layers, Plus, Sprout, TriangleAlert } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress";
import { VarianceBadge } from "@/components/ui/variance-badge";
import type { SubPlotProgress } from "@/lib/activities";
import { formatBaht, formatNumber, formatPercent, formatThaiShortDate, percentOf } from "@/lib/format";
import { PlotLink } from "@/components/plots/plot-link";

function HarvestBanner({ subPlot }: { subPlot: SubPlotProgress }) {
  const { harvest } = subPlot;
  if (harvest.kind === "done") {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
        <CircleCheck className="size-4 shrink-0" aria-hidden />
        เก็บเกี่ยวเสร็จแล้ว{harvest.date ? ` (${formatThaiShortDate(harvest.date)})` : ""}
      </p>
    );
  }
  if (harvest.kind === "overdue") {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        เลยกำหนดเก็บเกี่ยว {formatNumber(Math.abs(harvest.days))} วัน (แผน {formatThaiShortDate(harvest.date)})
      </p>
    );
  }
  if (harvest.kind === "upcoming") {
    const soon = harvest.days <= 14;
    return (
      <p
        className={clsx(
          "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium",
          soon ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-slate-600",
        )}
      >
        <CalendarClock className="size-4 shrink-0" aria-hidden />
        {harvest.days === 0 ? "ถึงกำหนดเก็บเกี่ยววันนี้" : `อีก ${formatNumber(harvest.days)} วันถึงกำหนดเก็บเกี่ยว`} (
        {formatThaiShortDate(harvest.date)})
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
      <CalendarClock className="size-4 shrink-0" aria-hidden />
      {subPlot.harvestNote || "ยังไม่ได้วางแผนวันเก็บเกี่ยว (บันทึกกิจกรรมขั้น “เก็บเกี่ยว” พร้อมวันที่แผน)"}
    </p>
  );
}

export function SubPlotCard({ subPlot, onLog }: { subPlot: SubPlotProgress; onLog?: () => void }) {
  const budgetPct = percentOf(subPlot.totalCost, subPlot.budget);

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold text-slate-900">
            <Sprout className="size-4 shrink-0 text-emerald-700" aria-hidden />
            <PlotLink id={subPlot.id} name={subPlot.name} className="truncate" />
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {subPlot.cropType} · {formatNumber(subPlot.areaRai)} ไร่
            {subPlot.plantingDate ? ` · ปลูก ${formatThaiShortDate(subPlot.plantingDate)}` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold tabular-nums text-emerald-700">{formatPercent(subPlot.overallActual)}</p>
          <p className="text-xs tabular-nums text-sky-700">แผน {formatPercent(subPlot.overallPlan)}</p>
        </div>
      </header>

      <div>
        <VarianceBadge percent={subPlot.variancePercent} label={subPlot.varianceLabel} />
      </div>
      <HarvestBanner subPlot={subPlot} />

      <ol className="space-y-2.5" aria-label="ความคืบหน้า 5 ขั้นตอน">
        {subPlot.stages.map((stage) => (
          <li key={stage.index} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-x-3 gap-y-1">
            <span className="text-xs font-medium text-slate-600">
              {stage.index + 1}. {stage.name}
            </span>
            <div className="space-y-1">
              <ProgressBar value={stage.actual} tone="emerald" label={`${stage.name} จริง`} />
              <ProgressBar value={stage.plan} tone="sky" className="h-1.5" label={`${stage.name} แผน`} />
            </div>
            <span className="w-16 text-right text-[11px] leading-tight tabular-nums">
              <span className="block font-medium text-emerald-700">{formatPercent(stage.actual)}</span>
              <span className="block text-sky-700">{formatPercent(stage.plan)}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="space-y-1.5 rounded-xl bg-slate-50 p-3">
        <p className="flex flex-wrap justify-between gap-x-2 text-xs text-slate-500">
          <span>ต้นทุนสะสม vs งบประมาณ</span>
          <span className={clsx("font-medium tabular-nums", budgetPct > 100 ? "text-rose-700" : "text-slate-700")}>
            {formatBaht(subPlot.totalCost)} / {formatBaht(subPlot.budget)} ({formatPercent(budgetPct)})
          </span>
        </p>
        <ProgressBar
          value={budgetPct}
          tone={budgetPct > 100 ? "rose" : budgetPct > 85 ? "amber" : "emerald"}
          label="ต้นทุนเทียบงบประมาณ"
        />
      </div>

      <footer className="mt-auto flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
          <Layers className="size-3.5" aria-hidden /> {subPlot.activityCount} กิจกรรม
        </span>
        {onLog && (
          <button
            type="button"
            onClick={onLog}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-800"
          >
            <Plus className="size-4" aria-hidden /> บันทึกกิจกรรม
          </button>
        )}
      </footer>
    </article>
  );
}
