"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Area, AreaChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartLine, Coins, MapPin, TrendingDown, TrendingUp } from "lucide-react";
import type { ExpenseItem } from "@/lib/expenses";
import { categorySlices, monthlyTrend, plantBars, type CategorySlice } from "@/lib/expense-dashboard";
import { formatBaht, formatNumber } from "@/lib/format";

const PALETTE = ["#0B8A5E", "#84CC16", "#FACC15", "#F9A8D4", "#818CF8", "#38BDF8", "#A78BFA", "#CBD5E1"];

const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toLocaleString("th-TH", { maximumFractionDigits: 1 })}%` : "–");

function Panel({ icon: Icon, title, right, children }: { icon: typeof Coins; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="relative flex min-w-0 flex-col overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-10px_rgba(15,23,42,0.18)]">
      <svg className="pointer-events-none absolute right-0 bottom-0 h-14 w-28 opacity-20" viewBox="0 0 112 56" aria-hidden>
        <path d="M90 56 C86 36 92 18 108 2 C98 22 96 38 98 56Z" fill="#84CC16" />
        <path d="M76 56 C70 40 60 28 44 20 C62 26 74 38 82 56Z" fill="#16A34A" />
        <path d="M100 56 C104 44 108 36 112 32 L112 56Z" fill="#16A34A" />
      </svg>
      <header className="relative mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[17px] font-bold text-[#0F172A]">
          <Icon className="size-6 text-[#007D60]" aria-hidden /> {title}
        </h2>
        {right}
      </header>
      <div className="relative flex-1">{children}</div>
    </section>
  );
}

export function ExpenseAnalytics({
  list,
  trendList,
  today,
  activeCategory,
  activePlant,
  onCategory,
  onPlant,
}: {
  /** รายการตามตัวกรองทั้งหมด (ใช้กับสัดส่วนหมวด + Plant) */
  list: ExpenseItem[];
  /** รายการตามตัวกรอง ยกเว้นช่วงวันที่ (ใช้กับแนวโน้มรายเดือน) */
  trendList: ExpenseItem[];
  today: string;
  activeCategory: string;
  activePlant: string;
  onCategory: (slice: CategorySlice | null) => void;
  onPlant: (plantId: string) => void;
}) {
  const total = useMemo(() => list.reduce((s, e) => s + e.amount, 0), [list]);
  const slices = useMemo(() => categorySlices(list), [list]);
  const plants = useMemo(() => plantBars(list), [list]);
  const [months, setMonths] = useState<3 | 6 | 12>(6);
  const trend = useMemo(() => monthlyTrend(trendList, months, today), [trendList, months, today]);
  const maxPlant = Math.max(1, ...plants.map((p) => p.total));

  const last = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  const mom = prev && prev.amount > 0 ? ((last.amount - prev.amount) / prev.amount) * 100 : null;

  return (
    <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-[1.25fr_1fr_1.1fr]">
      {/* A — สัดส่วนตามประเภท */}
      <Panel icon={Coins} title="สัดส่วนค่าใช้จ่ายตามประเภท">
        {slices.length === 0 ? (
          <Empty />
        ) : (
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <div className="relative size-40 shrink-0 2xl:size-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="amount"
                    nameKey="name"
                    innerRadius="58%"
                    outerRadius="98%"
                    paddingAngle={1.5}
                    stroke="#fff"
                    strokeWidth={2}
                    isAnimationActive={false}
                    onClick={(d) => onCategory((d as unknown as { payload?: CategorySlice }).payload ?? null)}
                    className="cursor-pointer"
                  >
                    {slices.map((s, i) => (
                      <Cell key={s.name} fill={PALETTE[s.name === "อื่นๆ" ? 7 : i % 7]} opacity={activeCategory && !s.members.includes(activeCategory) ? 0.35 : 1} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatBaht(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-sm font-semibold text-[#334155]">รวม</p>
                  <p className="text-xl leading-tight font-bold text-[#0F172A] tabular-nums">{formatBaht(total)}</p>
                </div>
              </div>
            </div>
            <ul className="w-full min-w-0 space-y-1 text-[13px]">
              {slices.map((s, i) => {
                const on = activeCategory && s.members.includes(activeCategory);
                return (
                  <li key={s.name}>
                    <button
                      type="button"
                      onClick={() => onCategory(on ? null : s)}
                      className={clsx("grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-2 rounded-md px-1.5 py-0.5 text-left hover:bg-[#E8F5E9]", on && "bg-[#E8F5E9] font-semibold")}
                    >
                      <span className="size-3 rounded-full" style={{ background: PALETTE[s.name === "อื่นๆ" ? 7 : i % 7] }} aria-hidden />
                      <span className="leading-tight text-[#0F172A]">{s.name}</span>
                      <span className="w-12 text-right text-[#64748B] tabular-nums">{pct(s.amount, total)}</span>
                      <span className="w-20 text-right font-semibold text-[#0F172A] tabular-nums">{formatBaht(s.amount)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Panel>

      {/* B — ตามพื้นที่ Plant */}
      <Panel icon={MapPin} title="ค่าใช้จ่ายตามพื้นที่ (Plant)">
        {plants.length === 0 ? (
          <Empty />
        ) : (
          <div className="space-y-4 pt-2">
            {plants.map((p) => (
              <button
                key={p.plantId}
                type="button"
                onClick={() => onPlant(activePlant === p.plantId ? "" : p.plantId)}
                className={clsx("block w-full rounded-lg p-1 text-left hover:bg-[#F4F8F5]", activePlant === p.plantId && "bg-[#E8F5E9] ring-1 ring-[#007D60]/30")}
              >
                <div className="grid grid-cols-[72px_1fr] items-center gap-3">
                  <span className="truncate text-[15px] font-bold text-[#0F172A]">{p.name}</span>
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 min-w-0 overflow-hidden rounded-sm" style={{ width: `${Math.max(4, (p.total / maxPlant) * 72)}%` }}>
                      <span className="h-full bg-gradient-to-r from-[#0B8A5E] to-[#16A34A]" style={{ width: `${p.total ? (p.plot / p.total) * 100 : 0}%` }} title={`แปลงย่อย ${formatBaht(p.plot)}`} />
                      <span className="h-full bg-[#A3E635]" style={{ width: `${p.total ? (p.overhead / p.total) * 100 : 0}%` }} title={`ส่วนกลาง ${formatBaht(p.overhead)}`} />
                    </div>
                    <span className="shrink-0 text-sm font-bold whitespace-nowrap text-[#0F172A] tabular-nums">
                      {formatBaht(p.total)} <span className="font-medium text-[#64748B]">({pct(p.total, total)})</span>
                    </span>
                  </div>
                </div>
                <p className="mt-1 pl-[84px] text-[11px] text-[#64748B]">
                  แปลงย่อย {formatBaht(p.plot)} · ส่วนกลาง {formatBaht(p.overhead)}
                </p>
              </button>
            ))}
            <p className="flex items-center gap-3 text-[11px] text-[#64748B]">
              <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-[#0B8A5E]" />ค่าใช้จ่ายแปลงย่อย</span>
              <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-[#A3E635]" />ส่วนกลาง Plant</span>
            </p>
          </div>
        )}
      </Panel>

      {/* C — แนวโน้มรายเดือน */}
      <Panel
        icon={ChartLine}
        title="แนวโน้มค่าใช้จ่ายรายเดือน"
        right={
          <div className="flex rounded-lg bg-[#F1F5F9] p-0.5 text-xs">
            {([3, 6, 12] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMonths(m)} className={clsx("rounded-md px-2 py-1 font-medium", months === m ? "bg-white text-[#007D60] shadow-sm" : "text-[#64748B]")}>
                {m} ด.
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
          <span>
            {last.label}
            {last.partial ? " (ยังไม่ครบเดือน)" : ""}: <strong className="text-[#0F172A] tabular-nums">{formatBaht(last.amount)}</strong>
          </span>
          {prev && (
            <span>
              {prev.label}: <strong className="text-[#0F172A] tabular-nums">{formatBaht(prev.amount)}</strong>
            </span>
          )}
          {mom !== null && (
            <span className={clsx("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold", mom > 0 ? "bg-red-50 text-[#DC2626]" : "bg-emerald-50 text-[#16A34A]")}>
              {mom > 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
              {mom > 0 ? "+" : ""}
              {mom.toLocaleString("th-TH", { maximumFractionDigits: 1 })}%
            </span>
          )}
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend} margin={{ top: 22, right: 26, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="expTrend" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16A34A" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#16A34A" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#EEF2F6" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748B" }} interval={months === 12 ? 1 : 0} />
              <YAxis width={52} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748B" }} tickFormatter={(v) => formatNumber(Number(v))} />
              <Tooltip formatter={(v) => [formatBaht(Number(v)), "ค่าใช้จ่าย"]} labelFormatter={(l, p) => `${l}${p?.[0]?.payload?.partial ? " (ยังไม่ครบเดือน)" : ""}`} />
              <Area
                type="monotone"
                dataKey="amount"
                stroke="#0B8A5E"
                strokeWidth={2.5}
                fill="url(#expTrend)"
                isAnimationActive={false}
                dot={(props: { cx?: number; cy?: number; index?: number }) => {
                  const lastDot = props.index === trend.length - 1;
                  return <circle key={props.index} cx={props.cx} cy={props.cy} r={lastDot ? 6 : 4} fill={lastDot ? "#064E3B" : "#16A34A"} stroke="#fff" strokeWidth={2} strokeDasharray={lastDot && last.partial ? "2 2" : undefined} />;
                }}
              >
                {months <= 6 && (
                  <LabelList
                    dataKey="amount"
                    position="top"
                    offset={10}
                    content={(p) => {
                      const { x, y, value, index } = p as { x?: number; y?: number; value?: number; index?: number };
                      if (x == null || y == null || !value) return null;
                      const isLast = index === trend.length - 1;
                      const text = formatNumber(Number(value));
                      if (!isLast) return <text x={x} y={y - 8} textAnchor="middle" fontSize={12} fontWeight={600} fill="#0F172A">{text}</text>;
                      const w = text.length * 8 + 16;
                      return (
                        <g>
                          <rect x={x - w / 2} y={y - 30} width={w} height={22} rx={11} fill="#064E3B" />
                          <text x={x} y={y - 15} textAnchor="middle" fontSize={12} fontWeight={700} fill="#fff">{text}</text>
                        </g>
                      );
                    }}
                  />
                )}
              </Area>
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[11px] text-[#94A3B8]">ใช้ตัวกรอง Plant/แปลง/หมวด แต่ไม่จำกัดช่วงวันที่ · จุดเข้มสุด = เดือนล่าสุด</p>
      </Panel>
    </div>
  );
}

function Empty() {
  return <p className="grid h-40 place-items-center text-sm text-[#94A3B8]">ยังไม่มีข้อมูลในช่วงนี้</p>;
}
