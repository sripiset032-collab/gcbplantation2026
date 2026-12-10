import Link from "next/link";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, Target, ChartNoAxesColumnIncreasing, CircleDollarSign, Coins, Settings2, Tag, Truck, type LucideIcon } from "lucide-react";
import type { KpiData } from "@/lib/dashboard";
import { change, type MonthPoint } from "@/lib/dashboard-trends";
import { formatBaht, formatPercent, formatTonNumber, percentOf } from "@/lib/format";

const DECOR = [1, 1.35, 1.15, 1.6, 1.45, 1.9, 2.3];

/** Area chart in the card's top-right (step 25d). Real 6-month data when there are ≥2 months, else a soft decorative curve. */
function Spark({ values, tone }: { values: number[]; tone: "green" | "rose" | "slate" }) {
  const real = values.map((v) => (Number.isFinite(v) ? v : 0));
  const vs = real.filter((v) => v !== 0).length >= 2 ? real : DECOR;
  const w = 160;
  const h = 64;
  const min = Math.min(...vs, 0);
  const max = Math.max(...vs);
  const span = max - min || 1;
  const pts = vs.map((v, i) => [(i / (vs.length - 1)) * w, h - 6 - ((v - min) / span) * (h - 14)]);
  // smooth curve through the points
  let line = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    line += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  const color = tone === "rose" ? "#f43f5e" : tone === "slate" ? "#5b9bd5" : "#22c55e";
  const id = `spark-${tone}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="pointer-events-none absolute right-0 top-3 h-16 w-[58%]" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.38" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity="0.8" />
    </svg>
  );
}

function Chip({
  value,
  suffix,
  goodWhenUp = true,
  text,
  tone = "green",
}: {
  value: number | null;
  suffix: string;
  goodWhenUp?: boolean;
  text?: string;
  tone?: "green" | "rose" | "slate";
}) {
  const base = "flex w-full items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold";
  if (value === null) {
    if (!text) return null;
    return (
      <span
        className={clsx(
          base,
          tone === "rose" ? "bg-rose-50 text-rose-700" : tone === "slate" ? "bg-slate-50 text-slate-500" : "bg-emerald-50 text-emerald-800",
        )}
      >
        <Target className="size-3.5 shrink-0" aria-hidden />
        {text}
      </span>
    );
  }
  const up = value >= 0;
  const good = up === goodWhenUp;
  return (
    <span className={clsx(base, good ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700")}>
      {up ? <ArrowUpRight className="size-3.5 shrink-0" aria-hidden /> : <ArrowDownRight className="size-3.5 shrink-0" aria-hidden />}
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
        "relative flex min-h-44 min-w-0 flex-col gap-1 overflow-hidden rounded-2xl border p-4 shadow-sm",
        danger ? "border-rose-100 bg-gradient-to-br from-rose-50 via-rose-50/60 to-white" : "border-slate-200 bg-white",
        href && "transition hover:-translate-y-0.5 hover:shadow-md",
      )}
    >
      {spark}
      <p className={clsx("relative flex items-center gap-2 text-[15px] font-bold leading-tight text-slate-900", spark && "pr-[35%]")}>
        <Icon className={clsx("size-7 shrink-0 stroke-[1.75]", danger ? "text-rose-600" : "text-emerald-600")} aria-hidden />
        {label}
      </p>
      <p className={clsx("relative mt-2 truncate text-[1.75rem] font-bold leading-tight tracking-tight tabular-nums", danger ? "text-rose-600" : "text-slate-900")}>
        {value}
      </p>
      {sub && <p className="relative truncate text-xs text-slate-500">{sub}</p>}
      {chip && <div className="relative mt-auto pt-2">{chip}</div>}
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
    <div className={clsx("grid grid-cols-2 gap-3 md:grid-cols-3", showProfit ? "xl:grid-cols-6" : "xl:grid-cols-5")}>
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
            <Chip value={change(now?.revenue ?? 0, prev?.revenue ?? 0)} suffix={vsPrev} text="ยังไม่มีข้อมูลเดือนก่อน" tone="slate" />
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
        chip={<Chip value={change(now?.cost ?? 0, prev?.cost ?? 0)} suffix={vsPrev} goodWhenUp={false} text="ยังไม่มีข้อมูลเดือนก่อน" tone="slate" />}
        spark={<Spark values={months.map((m) => m.cost)} tone="slate" />}
      />
      {showProfit && (
        <Tile
          icon={CircleDollarSign}
          label="กำไรสุทธิ"
          danger={profit < 0}
          value={formatBaht(profit)}
          sub={kpi.profitMargin === null ? "ยังไม่มีรายได้" : <>อัตรากำไร {formatPercent(kpi.profitMargin)}</>}
          chip={<Chip value={kpi.profitMargin} suffix="จากรายได้" text="ยังไม่มีรายได้" tone="slate" />}
          spark={<Spark values={months.map((m) => m.revenue - m.cost)} tone={profit < 0 ? "rose" : "green"} />}
        />
      )}
      <Tile
        icon={Tag}
        label="ราคาขายเฉลี่ย บาท/ตัน"
        value={avgPrice === null ? "—" : formatBaht(avgPrice)}
        sub="รายได้รวม ÷ ตันที่ส่งมอบ"
        chip={<Chip value={change(price(now), price(prev))} suffix={vsPrev} text="ยังไม่มีข้อมูลเดือนก่อน" tone="slate" />}
      />
      <Tile
        icon={Settings2}
        label="ต้นทุนเฉลี่ย บาท/ตัน"
        value={costPerTon === null ? "—" : formatBaht(costPerTon)}
        sub="ต้นทุนรวม ÷ ตันที่ส่งมอบ"
        chip={<Chip value={change(unitCost(now), unitCost(prev))} suffix={vsPrev} goodWhenUp={false} text="ยังไม่มีข้อมูลเดือนก่อน" tone="slate" />}
      />
      <Tile
        icon={Truck}
        label="ส่งมอบแล้ว"
        href={`/deliveries${q}`}
        value={<>{formatTonNumber(kpi.deliveredTons)} <span className="text-base font-medium text-slate-500">ตัน</span></>}
        sub={monthTons && monthTons.target > 0 ? <>เดือนนี้ {formatTonNumber(monthTons.actual)} / เป้า {formatTonNumber(monthTons.target)} ตัน</> : <>เดือนนี้ {formatTonNumber(now?.tons ?? 0)} ตัน</>}
        chip={tonsPct !== null ? <Chip value={null} suffix="" text={`${formatPercent(tonsPct)} ของเป้าหมาย`} /> : <Chip value={change(now?.tons ?? 0, prev?.tons ?? 0)} suffix={vsPrev} text="ยังไม่มีข้อมูลเดือนก่อน" tone="slate" />}
      />
    </div>
  );
}
