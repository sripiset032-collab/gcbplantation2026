import Link from "next/link";
import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import { Coins, Gauge, Scale, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress";
import type { KpiData } from "@/lib/dashboard";
import { formatBaht, formatPercent, formatTonNumber, formatTons, percentOf } from "@/lib/format";

function KpiCard({
  icon: Icon,
  label,
  value,
  children,
  accent = "emerald",
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  children?: React.ReactNode;
  accent?: "emerald" | "slate" | "amber";
  /** Step 24: the card opens the page behind the number */
  href?: string;
}) {
  const Wrapper = href ? Link : "div";
  return (
    <Wrapper
      href={href as string}
      className={clsx(
        "flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm",
        href && "transition hover:border-emerald-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-emerald-600",
      )}
    >
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <span
          className={clsx(
            "grid size-8 place-items-center rounded-lg",
            accent === "emerald" && "bg-emerald-50 text-emerald-700",
            accent === "slate" && "bg-slate-100 text-slate-700",
            accent === "amber" && "bg-amber-50 text-amber-700",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        {label}
        {href && <ChevronRight className="ml-auto size-4 text-slate-300" aria-hidden />}
      </div>
      <p className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-[1.7rem]">
        {value}
      </p>
      {children}
    </Wrapper>
  );
}

export function KpiCards({ kpi, showProfit, plantCode = null }: { kpi: KpiData; showProfit: boolean; plantCode?: string | null }) {
  const q = plantCode ? `?plant=${encodeURIComponent(plantCode)}` : "";
  const revenuePct = percentOf(kpi.actualRevenue, kpi.targetRevenue);
  const budgetPct = percentOf(kpi.totalCost, kpi.totalBudget);
  const tonsPct = percentOf(kpi.deliveredTons, kpi.targetTons);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard icon={TrendingUp} label="รายได้รวม vs แผนรายได้" value={formatBaht(kpi.actualRevenue)} href={`/deliveries${q}`}>
        <ProgressBar value={revenuePct} label="รายได้จริงเทียบแผน" />
        <p className="flex justify-between text-xs text-slate-500">
          <span>แผน {formatBaht(kpi.targetRevenue)}</span>
          <span className="font-medium tabular-nums text-slate-700">{formatPercent(revenuePct)}</span>
        </p>
      </KpiCard>

      <KpiCard
        icon={Wallet}
        label="ต้นทุนรวม (แปลงย่อย + ส่วนกลาง)"
        value={formatBaht(kpi.totalCost)}
        accent="slate"
        href={`/expenses${q}`}
      >
        <ProgressBar
          value={budgetPct}
          tone={budgetPct > 100 ? "rose" : budgetPct > 85 ? "amber" : "emerald"}
          label="ต้นทุนเทียบงบประมาณแปลงย่อย"
        />
        <p className="flex flex-wrap justify-between gap-x-2 text-xs text-slate-500">
          <span>
            แปลงย่อย {formatBaht(kpi.subPlotCost)} · ส่วนกลาง {formatBaht(kpi.overheadCost)}
          </span>
          <span className="font-medium tabular-nums text-slate-700">
            {formatPercent(budgetPct)} ของงบ
          </span>
        </p>
      </KpiCard>

      <KpiCard
        icon={Scale}
        label="จำนวนตันจริง / แผน"
        href={`/deliveries${q}`}
        value={
          <>
            {formatTonNumber(kpi.deliveredTons)}
            <span className="text-base font-normal text-slate-400"> / {formatTons(kpi.targetTons)}</span>
          </>
        }
      >
        <ProgressBar value={tonsPct} label="ตันที่ส่งมอบเทียบเป้าหมาย" />
        <p className="flex justify-between text-xs text-slate-500">
          <span>ส่งมอบแล้ว</span>
          <span className="font-medium tabular-nums text-slate-700">{formatPercent(tonsPct)}</span>
        </p>
      </KpiCard>

      {showProfit && kpi.netProfit !== null ? (
        <KpiCard
          icon={Coins}
          label="กำไรสุทธิ & ต้นทุนเฉลี่ย/ตัน"
          value={
            <span className={kpi.netProfit < 0 ? "text-rose-700" : "text-emerald-700"}>
              {formatBaht(kpi.netProfit)}
            </span>
          }
          accent="amber"
        >
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-50 px-2.5 py-2">
              <dt className="text-slate-500">อัตรากำไร</dt>
              <dd className="font-semibold tabular-nums text-slate-800">
                {kpi.profitMargin === null ? "ยังไม่มีรายได้" : formatPercent(kpi.profitMargin)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-2">
              <dt className="text-slate-500">ต้นทุน/ตัน</dt>
              <dd className="font-semibold tabular-nums text-slate-800">
                {kpi.costPerTon === null ? "ยังไม่มีการส่งมอบ" : formatBaht(kpi.costPerTon)}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-slate-400">เห็นเฉพาะ PM และผู้บริหาร</p>
        </KpiCard>
      ) : (
        <KpiCard
          icon={Gauge}
          label="ความคืบหน้าเฉลี่ย (จริง vs แผน)"
          href={`/activities${q}`}
          value={formatPercent(kpi.avgActualPercent)}
          accent="slate"
        >
          <ProgressBar value={kpi.avgActualPercent} label="ความคืบหน้าจริงเฉลี่ย" />
          <p className="flex justify-between text-xs text-slate-500">
            <span>แผน {formatPercent(kpi.avgPlanPercent)}</span>
            <span
              className={clsx(
                "font-medium tabular-nums",
                kpi.avgActualPercent - kpi.avgPlanPercent < 0 ? "text-rose-700" : "text-emerald-700",
              )}
            >
              {kpi.avgActualPercent - kpi.avgPlanPercent >= 0 ? "+" : ""}
              {formatPercent(kpi.avgActualPercent - kpi.avgPlanPercent)}
            </span>
          </p>
        </KpiCard>
      )}
    </div>
  );
}
