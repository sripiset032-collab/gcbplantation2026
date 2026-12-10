import Link from "next/link";
import clsx from "clsx";
import { Building2, Layers, MapPin, UserRound, X } from "lucide-react";
import { DualProgress, ProgressBar } from "@/components/ui/progress";
import type { PlantCardData } from "@/lib/dashboard";
import { formatBaht, formatNumber, formatPercent, formatTonNumber, percentOf } from "@/lib/format";

export function PlantCards({
  plants,
  selectedCode,
  showProfit,
}: {
  plants: PlantCardData[];
  selectedCode: string | null;
  showProfit: boolean;
}) {
  return (
    <section aria-labelledby="plant-cards-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="plant-cards-title" className="font-semibold text-slate-900">
          สรุปราย Plant
          <span className="ml-2 text-sm font-normal text-slate-500">คลิกการ์ดเพื่อกรองแดชบอร์ด</span>
        </h2>
        {selectedCode && (
          <Link
            href="/dashboard"
            scroll={false}
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
          >
            <X className="size-3.5" aria-hidden /> ดูทุก Plant
          </Link>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {plants.map((plant) => {
          const selected = plant.code === selectedCode;
          const dimmed = selectedCode !== null && !selected;
          const tonsPct = percentOf(plant.deliveredTons, plant.targetTons);

          return (
            <Link
              key={plant.plantId}
              href={selected ? "/dashboard" : `/dashboard?plant=${encodeURIComponent(plant.code)}`}
              scroll={false}
              aria-current={selected ? "true" : undefined}
              className={clsx(
                "group block rounded-2xl border bg-white p-5 shadow-sm transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600",
                selected ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-slate-200 hover:border-emerald-300",
                dimmed && "opacity-60 hover:opacity-100",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-slate-900">
                    <Building2 className="size-4 shrink-0 text-emerald-700" aria-hidden />
                    <span className="truncate">{plant.name}</span>
                  </p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                    {plant.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5" aria-hidden /> {plant.location}
                      </span>
                    )}
                    {plant.managerName && (
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="size-3.5" aria-hidden /> {plant.managerName}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Layers className="size-3.5" aria-hidden /> {plant.subPlotCount} แปลงย่อย ·{" "}
                      {formatNumber(plant.areaRai)} ไร่
                    </span>
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {plant.code}
                </span>
              </div>

              <dl
                className={clsx(
                  "mt-4 grid gap-3 text-sm",
                  showProfit ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3",
                )}
              >
                <div>
                  <dt className="text-xs text-slate-500">รายได้จริง</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{formatBaht(plant.actualRevenue)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">แผนรายได้</dt>
                  <dd className="font-semibold tabular-nums text-slate-600">{formatBaht(plant.targetRevenue)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">ต้นทุนรวม</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{formatBaht(plant.totalCost)}</dd>
                  <dd className="text-[11px] text-slate-400">ส่วนกลาง {formatBaht(plant.overheadCost)}</dd>
                </div>
                {showProfit && plant.netProfit !== null && (
                  <div>
                    <dt className="text-xs text-slate-500">กำไรสุทธิ</dt>
                    <dd
                      className={clsx(
                        "font-semibold tabular-nums",
                        plant.netProfit < 0 ? "text-rose-700" : "text-emerald-700",
                      )}
                    >
                      {formatBaht(plant.netProfit)}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="flex justify-between text-xs text-slate-500">
                    <span>ตันส่งมอบ</span>
                    <span className="tabular-nums text-slate-700">
                      {formatTonNumber(plant.deliveredTons)} / {formatTonNumber(plant.targetTons)} ตัน (
                      {formatPercent(tonsPct)})
                    </span>
                  </p>
                  <ProgressBar value={tonsPct} label={`ตันส่งมอบ ${plant.name}`} />
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-500">ความคืบหน้าเฉลี่ย (จริง / แผน)</p>
                  <DualProgress actual={plant.avgActualPercent} plan={plant.avgPlanPercent} />
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
