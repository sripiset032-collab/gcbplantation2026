import Link from "next/link";
import clsx from "clsx";
import { ChevronRight, Coins, Receipt, Scale, Tag, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import type { CategoryDatum, KpiData } from "@/lib/dashboard";
import { formatBaht, formatPercent, formatTonNumber, percentOf } from "@/lib/format";

// Categorical slots (validated order). 6th = "อื่นๆ" in neutral grey.
const SLOTS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#6a4ce2"];
const OTHER = "#94a3b8";

function Tile({
  icon: Icon,
  label,
  value,
  foot,
  href,
  tone = "slate",
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  foot?: React.ReactNode;
  href?: string;
  tone?: "emerald" | "slate" | "amber" | "sky";
}) {
  const Wrapper = href ? Link : "div";
  return (
    <Wrapper
      href={href as string}
      className={clsx(
        "flex min-w-0 flex-col gap-1 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm",
        href && "transition hover:border-emerald-300 hover:shadow-md",
      )}
    >
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <span
          className={clsx(
            "grid size-7 place-items-center rounded-lg",
            tone === "emerald" && "bg-emerald-50 text-emerald-700",
            tone === "slate" && "bg-slate-100 text-slate-700",
            tone === "amber" && "bg-amber-50 text-amber-700",
            tone === "sky" && "bg-sky-50 text-sky-700",
          )}
        >
          <Icon className="size-3.5" aria-hidden />
        </span>
        {label}
        {href && <ChevronRight className="ml-auto size-4 text-slate-300" aria-hidden />}
      </p>
      <p className="mt-1 truncate text-xl font-semibold sm:text-2xl tracking-tight tabular-nums text-slate-900">{value}</p>
      {foot && <p className="text-xs text-slate-500">{foot}</p>}
    </Wrapper>
  );
}

/** Step 25 — money first: revenue, cost, profit, cost/ton, tons + cost mix bar. */
export function FinanceOverview({
  kpi,
  categories,
  showProfit,
  plantCode = null,
  monthTarget = null,
}: {
  /** Step 25b: this month's sales target (from /targets) */
  monthTarget?: { target: number; actual: number } | null;
  kpi: KpiData;
  categories: CategoryDatum[];
  showProfit: boolean;
  plantCode?: string | null;
}) {
  const q = plantCode ? `?plant=${encodeURIComponent(plantCode)}` : "";
  const costPerTon = kpi.deliveredTons > 0 ? kpi.totalCost / kpi.deliveredTons : null;
  const revenuePerTon = kpi.deliveredTons > 0 ? kpi.actualRevenue / kpi.deliveredTons : null;

  const withSpend = categories.filter((c) => c.amount > 0);
  const top = withSpend.slice(0, SLOTS.length);
  const rest = withSpend.slice(SLOTS.length);
  const mix = [
    ...top.map((c, i) => ({ name: c.category, amount: c.amount, color: SLOTS[i] })),
    ...(rest.length ? [{ name: `อื่นๆ (${rest.length} หมวด)`, amount: rest.reduce((a, c) => a + c.amount, 0), color: OTHER }] : []),
  ];
  const mixTotal = mix.reduce((a, m) => a + m.amount, 0);

  return (
    <section aria-label="รายได้และต้นทุน" className="space-y-3">
      <div className={clsx("grid grid-cols-2 gap-3", showProfit ? "lg:grid-cols-3" : "lg:grid-cols-5")}>
        <Tile
          icon={TrendingUp}
          tone="emerald"
          label="รายได้รวม"
          value={formatBaht(kpi.actualRevenue)}
          href={`/deliveries${q}`}
          foot={
            monthTarget ? (
              <>
                เดือนนี้ {formatBaht(monthTarget.actual)} / เป้า {formatBaht(monthTarget.target)} ·{" "}
                {formatPercent(percentOf(monthTarget.actual, monthTarget.target))}
              </>
            ) : (
              "รวมทุกการส่งมอบ"
            )
          }
        />
        <Tile
          icon={Wallet}
          label="ต้นทุนรวม"
          value={formatBaht(kpi.totalCost)}
          href={`/expenses${q}`}
          foot={<>แปลง {formatBaht(kpi.subPlotCost)} · ส่วนกลาง {formatBaht(kpi.overheadCost)}</>}
        />
        {showProfit && kpi.netProfit !== null && (
          <Tile
            icon={Coins}
            tone="amber"
            label="กำไรสุทธิ"
            value={<span className={kpi.netProfit < 0 ? "text-rose-700" : "text-emerald-700"}>{formatBaht(kpi.netProfit)}</span>}
            foot={kpi.profitMargin === null ? "ยังไม่มีรายได้" : <>อัตรากำไร {formatPercent(kpi.profitMargin)}</>}
          />
        )}
        <Tile
          icon={Tag}
          tone="emerald"
          label="ราคาขายเฉลี่ย บาท/ตัน"
          value={revenuePerTon === null ? "—" : formatBaht(revenuePerTon)}
          foot={revenuePerTon === null ? "ยังไม่มีการส่งมอบ" : "รายได้รวม ÷ ตันที่ส่งมอบ"}
        />
        <Tile
          icon={Receipt}
          tone="sky"
          label="ต้นทุนเฉลี่ย บาท/ตัน"
          value={costPerTon === null ? "—" : formatBaht(costPerTon)}
          foot={
            costPerTon === null || revenuePerTon === null ? "ต้นทุนรวม ÷ ตันที่ส่งมอบ" : (
              <>ส่วนต่าง {revenuePerTon - costPerTon >= 0 ? "+" : ""}{formatBaht(revenuePerTon - costPerTon)} / ตัน</>
            )
          }
        />
        <Tile
          icon={Scale}
          label="ส่งมอบแล้ว"
          value={<>{formatTonNumber(kpi.deliveredTons)} <span className="text-base font-normal text-slate-400">ตัน</span></>}
          href={`/deliveries${q}`}
          foot={kpi.targetTons > 0 ? <>เป้า {formatTonNumber(kpi.targetTons)} ตัน · {formatPercent(percentOf(kpi.deliveredTons, kpi.targetTons))}</> : undefined}
        />
      </div>

      {mixTotal > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-slate-900">ต้นทุนแยกตามหมวด</p>
            <Link href={`/expenses${q}`} className="text-xs text-emerald-700 hover:underline">
              ดูรายการค่าใช้จ่าย →
            </Link>
          </div>
          <div className="mt-3 flex h-4 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label="สัดส่วนต้นทุนแยกตามหมวด">
            {mix.map((m) => (
              <div
                key={m.name}
                title={`${m.name} ${formatBaht(m.amount)} (${formatPercent((m.amount / mixTotal) * 100)})`}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(m.amount / mixTotal) * 100}%`, background: m.color }}
              />
            ))}
          </div>
          <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {mix.map((m) => (
              <li key={m.name} className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: m.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-slate-600">{m.name}</span>
                <span className="font-medium tabular-nums text-slate-900">{formatBaht(m.amount)}</span>
                <span className="w-11 text-right tabular-nums text-slate-400">{formatPercent((m.amount / mixTotal) * 100)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
