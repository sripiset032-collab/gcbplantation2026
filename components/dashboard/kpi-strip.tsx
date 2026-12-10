import Link from "next/link";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, ChartNoAxesColumnIncreasing, CircleDollarSign, Coins, Settings2, Tag, Truck, type LucideIcon } from "lucide-react";
import type { KpiData } from "@/lib/dashboard";
import { change, type MonthPoint } from "@/lib/dashboard-trends";
import { formatBaht, formatPercent, formatTonNumber, percentOf } from "@/lib/format";

function Spark({ values, tone }: { values: number[]; tone: "green" | "rose" | "slate" }) {
  const vs = values.map((v) => (Number.isFinite(v) ? v : 0));
  if (vs.filter((v) => v !== 0).length < 2) return null;
  const w = 96;
  const h = 40;
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const span = max - min || 1;
  const pts = vs.map((v, i) => [(i / (vs.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 8)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const color = tone === "rose" ? "#e11d48" : tone === "slate" ? "#64748b" : "#16a34a";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="absolute right-2.5 top-2.5 h-8 w-16 opacity-70" aria-hidden>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={color} opacity="0.12" />
      <path d={line} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Chip({ value, suffix, goodWhenUp = true, text }: { value: number | null; suffix: string; goodWhenUp?: boolean; text?: string }) {
  if (value === null) {
    return text ? <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">{text}</span> : null;
  }
  const up = value >= 0;
  const good = up === goodWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
        good ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {up ? "+" : ""}
      {formatPercent(value)} {suffix}
    </span>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  sub,
  chip,
  spark,
  href,
  danger,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  chip?: React.ReactNode;
  spark?: React.ReactNode;
  href?: string;
  danger?: boolean;
}) {
  const Wrapper = href ? Link : "div";
  return (
    <Wrapper
      href={href as string}
      className={clsx(
        "relative flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-2xl border p-4 shadow-sm",
        danger ? "border-rose-100 bg-gradient-to-br from-rose-50 to-white" : "border-slate-200 bg-white",
        href && "transition hover:-translate-y-0.5 hover:shadow-md",
      )}
    >
      {spark}
      <p className="relative flex items-center gap-2 pr-14 text-sm font-semibold leading-tight text-slate-800">
        <Icon className={clsx("size-5", danger ? "text-rose-600" : "text-emerald-600")} aria-hidden />
        {label}
      </p>
      <p className={clsx("relative mt-1 truncate text-[1.6rem] font-bold leading-tight tracking-tight tabular-nums", danger ? "text-rose-600" : "text-slate-900")}>
        {value}
      </p>
      {sub && <p className="relative truncate text-xs text-slate-500">{sub}</p>}
      {chip && <div className="relative mt-auto pt-1">{chip}</div>}
    </Wrapper>
  );
}

/** Step 25c — six KPI cards (money on top), each with a 6-month sparkline and a change chip. */
export function KpiStrip({
  kpi,
  months,
  showProfit,
  plantCode = null,
  monthTarget = null,
  monthTons = null,
}: {
  kpi: KpiData;
  months: MonthPoint[];
  showProfit: boolean;
  plantCode?: string | null;
  monthTarget?: { target: number; actual: number } | null;
  /** this month's tons target (from /targets) */
  monthTons?: { target: number; actual: number } | null;
}) {
  const q = plantCode ? `?plant=${encodeURIComponent(plantCode)}` : "";
  const now = months[months.length - 1];
  const prev = months[months.length - 2];
  const price = (m?: MonthPoint) => (m && m.tons > 0 ? m.revenue / m.tons : 0);
  const unitCost = (m?: MonthPoint) => (m && m.tons > 0 ? m.cost / m.tons : 0);
  const avgPrice = kpi.deliveredTons > 0 ? kpi.actualRevenue / kpi.deliveredTons : null;
  const costPerTon = kpi.deliveredTons > 0 ? kpi.totalCost / kpi.deliveredTons : null;
  const profit = kpi.actualRevenue - kpi.totalCost;
  const vsPrev = "เทียบกับเดือนก่อน";
  const tonsPct = monthTons && monthTons.target > 0 ? percentOf(monthTons.actual, monthTons.target) : kpi.targetTons > 0 ? percentOf(kpi.deliveredTons, kpi.targetTons) : null;

  return (
    <div className={clsx("grid grid-cols-2 gap-3 lg:grid-cols-3", showProfit ? "2xl:grid-cols-6" : "2xl:grid-cols-5")}>
      <Tile
        icon={ChartNoAxesColumnIncreasing}
        label="รายได้รวม"
        value={formatBaht(kpi.actualRevenue)}
        href={`/deliveries${q}`}
        sub={monthTarget ? <>เดือนนี้ {formatBaht(monthTarget.actual)} / เป้า {formatBaht(monthTarget.target)}</> : <>เดือนนี้ {formatBaht(now?.revenue ?? 0)}</>}
        chip={
          monthTarget ? (
            <Chip value={null} suffix="" text={`${formatPercent(percentOf(monthTarget.actual, monthTarget.target))} ของเป้าเดือนนี้`} />
          ) : (
            <Chip value={change(now?.revenue ?? 0, prev?.revenue ?? 0)} suffix={vsPrev} />
          )
        }
        spark={<Spark values={months.map((m) => m.revenue)} tone="green" />}
      />
      <Tile
        icon={Coins}
        label="ต้นทุนรวม"
        value={formatBaht(kpi.totalCost)}
        href={`/expenses${q}`}
        sub={<>แปลง {formatBaht(kpi.subPlotCost)} · ส่วนกลาง {formatBaht(kpi.overheadCost)}</>}
        chip={<Chip value={change(now?.cost ?? 0, prev?.cost ?? 0)} suffix={vsPrev} goodWhenUp={false} />}
        spark={<Spark values={months.map((m) => m.cost)} tone="slate" />}
      />
      {showProfit && (
        <Tile
          icon={CircleDollarSign}
          label="กำไรสุทธิ"
          danger={profit < 0}
          value={formatBaht(profit)}
          sub={kpi.profitMargin === null ? "ยังไม่มีรายได้" : <>อัตรากำไร {formatPercent(kpi.profitMargin)}</>}
          chip={<Chip value={null} suffix="" text={`เดือนนี้ ${formatBaht((now?.revenue ?? 0) - (now?.cost ?? 0))}`} />}
          spark={<Spark values={months.map((m) => m.revenue - m.cost)} tone={profit < 0 ? "rose" : "green"} />}
        />
      )}
      <Tile
        icon={Tag}
        label="ราคาขายเฉลี่ย บาท/ตัน"
        value={avgPrice === null ? "—" : formatBaht(avgPrice)}
        sub="รายได้รวม ÷ ตันที่ส่งมอบ"
        chip={<Chip value={change(price(now), price(prev))} suffix={vsPrev} />}
        spark={<Spark values={months.map(price)} tone="green" />}
      />
      <Tile
        icon={Settings2}
        label="ต้นทุนเฉลี่ย บาท/ตัน"
        value={costPerTon === null ? "—" : formatBaht(costPerTon)}
        sub="ต้นทุนรวม ÷ ตันที่ส่งมอบ"
        chip={<Chip value={change(unitCost(now), unitCost(prev))} suffix={vsPrev} goodWhenUp={false} />}
        spark={<Spark values={months.map(unitCost)} tone="slate" />}
      />
      <Tile
        icon={Truck}
        label="ส่งมอบแล้ว"
        href={`/deliveries${q}`}
        value={<>{formatTonNumber(kpi.deliveredTons)} <span className="text-base font-medium text-slate-500">ตัน</span></>}
        sub={monthTons && monthTons.target > 0 ? <>เดือนนี้ {formatTonNumber(monthTons.actual)} / เป้า {formatTonNumber(monthTons.target)} ตัน</> : <>เดือนนี้ {formatTonNumber(now?.tons ?? 0)} ตัน</>}
        chip={tonsPct !== null ? <Chip value={null} suffix="" text={`${formatPercent(tonsPct)} ของเป้าหมาย`} /> : <Chip value={change(now?.tons ?? 0, prev?.tons ?? 0)} suffix={vsPrev} />}
        spark={<Spark values={months.map((m) => m.tons)} tone="green" />}
      />
    </div>
  );
}
