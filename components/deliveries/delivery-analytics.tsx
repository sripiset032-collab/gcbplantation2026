"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, BarChart3, CalendarClock, Gauge, Minus, PieChart as PieIcon, Target, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DeliveryRow } from "@/components/deliveries/delivery-table";
import type { DeliveryFilters } from "@/components/deliveries/filter-panel";
import { PO_STATUSES } from "@/lib/constants";
import { groupBy, monthLabel, monthProgress, trend, type Granularity, type SalesTarget } from "@/lib/delivery-analytics";
import { PAYMENT_STATUSES } from "@/lib/delivery-status";
import { formatBahtExact } from "@/lib/format";

const C = {
  primary: "#007F5F",
  dark: "#064E3B",
  green: "#16A34A",
  light: "#E8F5EE",
  amber: "#F59E0B",
  red: "#DC2626",
  blue: "#2563EB",
  gray: "#94A3B8",
  text2: "#64748B",
  border: "#E2E8F0",
};
/** ลำดับสีเขียวสำหรับหลายกลุ่ม (Plant / ลูกค้า / สินค้า) */
const SERIES = ["#007F5F", "#16A34A", "#34D399", "#0EA5A4", "#84CC16", "#94A3B8"];

const ton2 = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
const pctFmt = (v: number) => `${v.toLocaleString("th-TH", { maximumFractionDigits: 1 })}%`;
const bahtShort = (v: number) => (Math.abs(v) >= 1_000_000 ? `฿${(v / 1_000_000).toLocaleString("th-TH", { maximumFractionDigits: 2 })}M` : Math.abs(v) >= 1000 ? `฿${(v / 1000).toLocaleString("th-TH", { maximumFractionDigits: 1 })}K` : `฿${int.format(v)}`);

const card = "min-w-0 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_16px_-8px_rgba(15,23,42,0.08)]";

export interface AnalyticsProps {
  /** รายการตามตัวกรองทั้งหมด */
  rows: DeliveryRow[];
  /** ทุกรายการ (ใช้เทียบเป้ารายเดือน ซึ่งมีตัวเลือกเดือนของตัวเอง) */
  allRows: DeliveryRow[];
  targets: SalesTarget[];
  today: string;
  filters: DeliveryFilters;
  plants: { id: string; name: string }[];
  /** กดกราฟ → กรองตารางรายการ */
  onDrill: (patch: Partial<DeliveryFilters>) => void;
}

export function DeliveryAnalytics({ rows, allRows, targets, today, filters, plants, onDrill }: AnalyticsProps) {
  return (
    <div className="space-y-4">
      <TargetVsActual allRows={allRows} targets={targets} today={today} filters={filters} plants={plants} />
      <TrendCard rows={rows} targets={targets} filters={filters} />
      <div className="grid gap-4 lg:grid-cols-3">
        <PlantCard rows={rows} onDrill={onDrill} />
        <CustomerCard rows={rows} onDrill={onDrill} />
        <ProductCard rows={rows} onDrill={onDrill} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <StatusDonut
          title="สถานะเอกสาร PO"
          icon={PieIcon}
          rows={rows}
          statuses={[
            { key: "รอหลักฐาน PO", color: C.amber, match: (d) => d.poStatus === "รอหลักฐาน PO" },
            { key: "แนบ PO เรียบร้อย", color: C.green, match: (d) => d.poStatus === "แนบ PO เรียบร้อย" },
            { key: "วางบิลแล้ว", color: C.dark, match: (d) => d.poStatus === "วางบิลแล้ว" },
            { key: "อื่น ๆ", color: C.gray, match: (d) => !(PO_STATUSES as readonly string[]).includes(d.poStatus) },
          ]}
          onPick={(k) => (PO_STATUSES as readonly string[]).includes(k) && onDrill({ po: k, payment: "" })}
          note={(() => {
            const n = rows.filter((d) => !d.poNumber).length;
            return n > 0 ? `ยังไม่มีเลขที่ PO ${int.format(n)} รายการ` : null;
          })()}
          onNote={() => onDrill({ po: "__no_po_number", payment: "" })}
        />
        <StatusDonut
          title="สถานะการชำระเงิน"
          icon={PieIcon}
          rows={rows}
          amountOf={(d, key) => (key === "ชำระแล้ว" ? d.paid : key === "ชำระบางส่วน" ? d.totalAmount - d.paid : d.totalAmount)}
          statuses={PAYMENT_STATUSES.map((s) => ({
            key: s,
            color: s === "ชำระแล้ว" ? C.green : s === "ชำระบางส่วน" ? C.blue : s === "เกินกำหนดชำระ" ? C.red : C.amber,
            match: (d: DeliveryRow) => d.pay === s,
          }))}
          valueNote="ชำระบางส่วน = ยอดที่ยังค้าง"
          onPick={(k) => onDrill({ payment: k, po: "" })}
        />
      </div>
    </div>
  );
}

/* ---------------- เป้าเทียบจริง ---------------- */

function TargetVsActual({ allRows, targets, today, filters, plants }: Pick<AnalyticsProps, "allRows" | "targets" | "today" | "filters" | "plants">) {
  const months = useMemo(() => {
    const set = new Set<string>([today.slice(0, 7)]);
    for (const t of targets) set.add(t.month);
    for (const d of allRows) set.add(d.deliveryDate.slice(0, 7));
    return [...set].filter((m) => m <= today.slice(0, 7) || targets.some((t) => t.month === m)).sort().reverse().slice(0, 24);
  }, [targets, allRows, today]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const f = { plantId: filters.plant || undefined, product: filters.product || undefined };
  const p = monthProgress(allRows, targets, month, today, f);
  const perPlant = !filters.plant && plants.length > 1 ? plants.map((pl) => ({ ...pl, p: monthProgress(allRows, targets, month, today, { plantId: pl.id, product: f.product }) })) : [];
  const hasTarget = p.targetTons > 0 || p.targetAmount > 0;
  const onPace = p.volumePct !== null && p.elapsed > 0 ? p.volumePct / 100 >= p.elapsed : null;

  return (
    <section className={card} aria-label="เป้าเทียบจริงรายเดือน">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]">
          <Target className="size-5 text-[#007F5F]" aria-hidden /> เป้าเทียบจริงรายเดือน
          <span className="text-sm font-normal text-[#64748B]">
            {filters.plant ? plants.find((x) => x.id === filters.plant)?.name : "ทุก Plant"}
            {filters.product ? ` · ${filters.product}` : ""}
          </span>
        </h2>
        <select aria-label="เลือกเดือน" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </div>

      {!hasTarget && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          ยังไม่ได้กำหนดเป้าหมายของ {monthLabel(month)} — ตั้งได้ที่เมนู “แผนเป้ายอดขายรายเดือน” (ด้านล่างแสดงยอดจริงอย่างเดียว)
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr_16rem]">
        <GaugeBlock
          title="ปริมาณ (ตัน)"
          pct={p.volumePct}
          actual={`${ton2.format(p.actualTons)} ตัน`}
          target={p.targetTons > 0 ? `${ton2.format(p.targetTons)} ตัน` : null}
          remaining={p.targetTons > 0 ? `${ton2.format(p.remainingTons)} ตัน` : null}
          elapsed={p.elapsed}
          mom={change(p.actualTons, p.prevTons)}
        />
        <GaugeBlock
          title="ยอดขาย (บาท)"
          pct={p.revenuePct}
          actual={formatBahtExact(p.actualAmount)}
          target={p.targetAmount > 0 ? formatBahtExact(p.targetAmount) : null}
          remaining={p.targetAmount > 0 ? formatBahtExact(p.remainingAmount) : null}
          elapsed={p.elapsed}
          mom={change(p.actualAmount, p.prevAmount)}
        />
        <div className="grid content-start gap-3">
          <MiniStat icon={CalendarClock} label="เหลือในเดือน" value={`${p.daysLeft} วัน`} sub={`ส่งแล้ว ${int.format(p.trips)} เที่ยว`} />
          <MiniStat
            icon={Gauge}
            label="ต้องส่งเฉลี่ยต่อวัน"
            value={p.requiredPerDay === null ? "N/A" : `${ton2.format(p.requiredPerDay)} ตัน/วัน`}
            sub={p.targetTons <= 0 ? "ยังไม่ได้กำหนดเป้าหมาย" : p.daysLeft === 0 ? "เดือนนี้ปิดแล้ว" : p.remainingTons === 0 ? "ถึงเป้าแล้ว 🎉" : "เพื่อให้ถึงเป้าตัน"}
            tone={onPace === false ? "amber" : "green"}
          />
        </div>
      </div>

      {perPlant.length > 0 && (
        <div className="mt-5 space-y-3 border-t border-[#E2E8F0] pt-4">
          <p className="text-xs font-semibold text-[#64748B]">ราย Plant (ตัน: จริง / เป้า)</p>
          {perPlant.map(({ id, name, p: q }) => (
            <Bullet key={id} label={name} actual={q.actualTons} target={q.targetTons} elapsed={q.elapsed} unit="ตัน" />
          ))}
        </div>
      )}
    </section>
  );
}

function change(cur: number, prev: number): number | null {
  return prev > 0 ? ((cur - prev) / prev) * 100 : null;
}

function GaugeBlock({ title, pct, actual, target, remaining, elapsed, mom }: { title: string; pct: number | null; actual: string; target: string | null; remaining: string | null; elapsed: number; mom: number | null }) {
  const size = 132,
    stroke = 13,
    r = (size - stroke) / 2,
    c = 2 * Math.PI * r;
  const v = pct === null ? 0 : Math.min(pct, 100);
  const color = pct === null ? C.gray : pct >= 100 ? C.green : pct / 100 >= elapsed ? C.primary : C.amber;
  return (
    <div className="flex items-center gap-4 rounded-xl bg-[#F4F7F6] p-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} role="img" aria-label={`${title} ${pct === null ? "ไม่มีเป้า" : pctFmt(pct)}`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#DDE7E3" strokeWidth={stroke} />
          {pct !== null && (
            <>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
              {/* ขีดตามเวลาที่ผ่านไปของเดือน */}
              {elapsed > 0 && elapsed < 1 && (
                <line
                  x1={size / 2}
                  y1={stroke / 2 - 4}
                  x2={size / 2}
                  y2={stroke * 1.5 + 2}
                  stroke={C.dark}
                  strokeWidth={2}
                  transform={`rotate(${elapsed * 360} ${size / 2} ${size / 2})`}
                />
              )}
            </>
          )}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{pct === null ? "N/A" : pctFmt(pct)}</span>
          <span className="text-[11px] text-[#64748B]">ของเป้า</span>
        </div>
      </div>
      <dl className="min-w-0 space-y-1.5 text-sm">
        <dt className="text-xs font-semibold text-[#64748B]">{title}</dt>
        <dd className="text-xl leading-tight font-bold text-[#064E3B] tabular-nums">{actual}</dd>
        <dd className="text-xs text-[#64748B]">เป้า: {target ?? <span className="text-amber-700">ยังไม่ได้กำหนดเป้าหมาย</span>}</dd>
        {remaining && <dd className="text-xs text-[#64748B]">ขาดอีก: <span className="font-semibold text-[#0F172A]">{remaining}</span></dd>}
        <dd>
          <MoM value={mom} />
        </dd>
      </dl>
    </div>
  );
}

function MoM({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[11px] text-[#94A3B8]">ไม่มีข้อมูลเดือนก่อนให้เทียบ</span>;
  const up = value > 0.05,
    down = value < -0.05;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span className={clsx("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold", up ? "bg-[#E8F5EE] text-[#007F5F]" : down ? "bg-red-50 text-[#DC2626]" : "bg-slate-100 text-slate-600")}>
      <Icon className="size-3.5" aria-hidden />
      {pctFmt(Math.abs(value))} เทียบเดือนก่อน
    </span>
  );
}

function MiniStat({ icon: Icon, label, value, sub, tone = "green" }: { icon: typeof Gauge; label: string; value: string; sub?: string; tone?: "green" | "amber" }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[#E2E8F0] p-3">
      <span className={clsx("grid size-10 shrink-0 place-items-center rounded-full", tone === "green" ? "bg-[#E8F5EE] text-[#007F5F]" : "bg-amber-50 text-amber-600")}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-[#64748B]">{label}</p>
        <p className="font-bold text-[#0F172A] tabular-nums">{value}</p>
        {sub && <p className="text-[11px] text-[#64748B]">{sub}</p>}
      </div>
    </div>
  );
}

/** Bullet chart: แถบจริง + เส้นเป้า + จุดตามเวลา */
function Bullet({ label, actual, target, elapsed, unit }: { label: string; actual: number; target: number; elapsed: number; unit: string }) {
  const max = Math.max(actual, target, 0.0001) * 1.08;
  const pct = target > 0 ? (actual / target) * 100 : null;
  const behind = pct !== null && pct / 100 < elapsed;
  return (
    <div className="grid grid-cols-2 items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[9rem_1fr_11rem]">
      <span className="truncate font-medium text-[#0F172A]">{label}</span>
      <div className="relative order-last col-span-2 h-4 rounded-full bg-[#EEF2F1] sm:order-none sm:col-span-1" role="img" aria-label={`${label} ${ton2.format(actual)} จาก ${ton2.format(target)} ${unit}`}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(actual / max) * 100}%`, background: pct === null ? C.gray : behind ? C.amber : C.primary }} />
        {target > 0 && <div className="absolute -top-1 -bottom-1 w-0.5 rounded bg-[#0F172A]" style={{ left: `${(target / max) * 100}%` }} title={`เป้า ${ton2.format(target)} ${unit}`} />}
      </div>
      <span className="text-right text-xs text-[#64748B] tabular-nums">
        {ton2.format(actual)} / {target > 0 ? ton2.format(target) : "–"} {unit}
        {pct !== null && <span className={clsx("ml-1 font-semibold", behind ? "text-amber-700" : "text-[#007F5F]")}>{pctFmt(pct)}</span>}
      </span>
    </div>
  );
}

/* ---------------- แนวโน้ม ---------------- */

function TrendCard({ rows, targets, filters }: { rows: DeliveryRow[]; targets: SalesTarget[]; filters: DeliveryFilters }) {
  const [g, setG] = useState<Granularity>("day");
  const data = useMemo(() => trend(rows, targets, g, { plantId: filters.plant || undefined, product: filters.product || undefined }), [rows, targets, g, filters.plant, filters.product]);
  const hasTarget = data.some((d) => d.targetTons !== null);
  return (
    <section className={card} aria-label="แนวโน้มการส่งมอบ">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]">
          <BarChart3 className="size-5 text-[#007F5F]" aria-hidden /> แนวโน้มการส่งมอบ
          <span className="text-sm font-normal text-[#64748B]">ตัน (แท่ง) · บาท (เส้น)</span>
        </h2>
        <div role="group" aria-label="ช่วงเวลา" className="flex rounded-xl bg-[#F4F7F6] p-1">
          {(
            [
              ["day", "รายวัน"],
              ["week", "รายสัปดาห์"],
              ["month", "รายเดือน"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={g === k} onClick={() => setG(k)} className={clsx("rounded-lg px-3 py-1 text-xs font-semibold", g === k ? "bg-white text-[#064E3B] shadow-sm" : "text-[#64748B]")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {data.length === 0 ? (
        <Empty text="ไม่มีรายการในช่วงที่เลือก" />
      ) : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF2F1" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: C.text2 }} tickLine={false} axisLine={{ stroke: C.border }} interval="preserveStartEnd" minTickGap={12} />
              <YAxis yAxisId="t" tick={{ fontSize: 11, fill: C.text2 }} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => int.format(v)} label={{ value: "ตัน", angle: -90, position: "insideLeft", fontSize: 11, fill: C.text2 }} />
              <YAxis yAxisId="b" orientation="right" tick={{ fontSize: 11, fill: C.text2 }} tickLine={false} axisLine={false} width={56} tickFormatter={bahtShort} />
              <Tooltip
                formatter={(v, name) => (name === "มูลค่า (บาท)" ? formatBahtExact(Number(v)) : `${ton2.format(Number(v))} ตัน`)}
                contentStyle={{ borderRadius: 12, borderColor: C.border, fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="t" dataKey="tons" name="น้ำหนัก (ตัน)" fill={C.green} radius={[6, 6, 0, 0]} maxBarSize={36} isAnimationActive={false} />
              {hasTarget && <Line yAxisId="t" dataKey="targetTons" name="เป้า (ตัน)" stroke={C.dark} strokeDasharray="5 4" dot={false} strokeWidth={2} isAnimationActive={false} connectNulls />}
              <Line yAxisId="b" dataKey="amount" name="มูลค่า (บาท)" stroke={C.amber} strokeWidth={2.5} dot={{ r: 2.5 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {g !== "month" && targets.length > 0 && <p className="mt-2 text-[11px] text-[#64748B]">เส้นเป้าแสดงในมุมมองรายเดือน (เป้าตั้งเป็นรายเดือน)</p>}
    </section>
  );
}

/* ---------------- ตามกลุ่ม ---------------- */

function PlantCard({ rows, onDrill }: { rows: DeliveryRow[]; onDrill: AnalyticsProps["onDrill"] }) {
  const data = useMemo(() => groupBy(rows, (d) => d.plantId, (d) => d.plantName), [rows]);
  return (
    <section className={card} aria-label="ยอดขายราย Plant">
      <CardTitle icon={BarChart3} title="ยอดขายราย Plant" />
      {data.length === 0 ? (
        <Empty />
      ) : (
        <>
          <div style={{ height: Math.max(90, data.length * 48) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="label" width={80} tick={{ fontSize: 12, fill: "#0F172A" }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v) => formatBahtExact(Number(v))} contentStyle={{ borderRadius: 12, borderColor: C.border, fontSize: 12 }} />
                <Bar dataKey="amount" name="ยอดขาย" radius={[0, 6, 6, 0]} isAnimationActive={false} cursor="pointer" onClick={(_, i) => onDrill({ plant: data[i].key, subPlot: "" })}>
                  {data.map((d, i) => (
                    <Cell key={d.key} fill={SERIES[i % SERIES.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <GroupList rows={data} onPick={(k) => onDrill({ plant: k, subPlot: "" })} />
        </>
      )}
    </section>
  );
}

function CustomerCard({ rows, onDrill }: { rows: DeliveryRow[]; onDrill: AnalyticsProps["onDrill"] }) {
  const data = useMemo(() => groupBy(rows, (d) => d.customerId ?? `name:${d.customerName}`, (d) => d.customerName), [rows]);
  const top = data.slice(0, 5);
  const rest = data.slice(5);
  const others = rest.reduce((a, g) => a + g.share, 0);
  return (
    <section className={card} aria-label="ลูกค้า 5 อันดับแรก">
      <CardTitle icon={Users} title="ลูกค้า 5 อันดับแรก" />
      {top.length === 0 ? (
        <Empty />
      ) : (
        <ul className="space-y-3">
          {top.map((g, i) => (
            <li key={g.key}>
              <button type="button" onClick={() => onDrill({ customer: g.key })} className="w-full text-left">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-[#0F172A] hover:text-[#007F5F]">
                    <span className="mr-1.5 text-xs text-[#94A3B8]">{i + 1}</span>
                    {g.label}
                  </span>
                  <span className="shrink-0 font-semibold text-[#064E3B] tabular-nums">{formatBahtExact(g.amount)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-[#EEF2F1]">
                  <div className="h-2 rounded-full" style={{ width: `${Math.max(2, g.share)}%`, background: SERIES[i % SERIES.length] }} />
                </div>
                <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                  {ton2.format(g.tons)} ตัน · เฉลี่ย {g.avgPrice === null ? "–" : formatBahtExact(g.avgPrice)}/ตัน · {pctFmt(g.share)}
                </p>
              </button>
            </li>
          ))}
          {rest.length > 0 && <li className="text-xs text-[#64748B]">ลูกค้าอื่นอีก {rest.length} ราย รวม {pctFmt(others)}</li>}
        </ul>
      )}
    </section>
  );
}

function ProductCard({ rows, onDrill }: { rows: DeliveryRow[]; onDrill: AnalyticsProps["onDrill"] }) {
  const data = useMemo(() => groupBy(rows, (d) => d.product, (d) => d.product), [rows]);
  return (
    <section className={card} aria-label="สัดส่วนสินค้า">
      <CardTitle icon={PieIcon} title="สัดส่วนสินค้า" />
      {data.length === 0 ? (
        <Empty />
      ) : (
        <div className="flex items-center gap-4">
          <div className="size-32 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="amount" nameKey="label" innerRadius="62%" outerRadius="100%" paddingAngle={2} isAnimationActive={false} cursor="pointer" onClick={(_, i) => onDrill({ product: data[i].key })}>
                  {data.map((d, i) => (
                    <Cell key={d.key} fill={SERIES[i % SERIES.length]} stroke="#fff" />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => formatBahtExact(Number(v))} contentStyle={{ borderRadius: 12, borderColor: C.border, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <GroupList rows={data} onPick={(k) => onDrill({ product: k })} dots />
        </div>
      )}
    </section>
  );
}

function GroupList({ rows, onPick, dots }: { rows: ReturnType<typeof groupBy>; onPick: (key: string) => void; dots?: boolean }) {
  return (
    <ul className="mt-2 min-w-0 flex-1 space-y-1.5">
      {rows.map((g, i) => (
        <li key={g.key}>
          <button type="button" onClick={() => onPick(g.key)} className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-xs hover:bg-[#F4F7F6]">
            {dots && <span className="size-2.5 shrink-0 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />}
            {dots ? (
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2">
                  <span className="truncate font-medium text-[#0F172A]">{g.label}</span>
                  <span className="font-semibold text-[#064E3B] tabular-nums">{pctFmt(g.share)}</span>
                </span>
                <span className="block text-[11px] text-[#64748B] tabular-nums">
                  {ton2.format(g.tons)} ตัน · {g.avgPrice === null ? "–" : `฿${int.format(g.avgPrice)}/ตัน`}
                </span>
              </span>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate font-medium text-[#0F172A]">{g.label}</span>
                <span className="text-[#64748B] tabular-nums">{ton2.format(g.tons)} ตัน</span>
                <span className="w-20 text-right text-[#64748B] tabular-nums">{g.avgPrice === null ? "–" : `฿${int.format(g.avgPrice)}/ตัน`}</span>
                <span className="w-12 text-right font-semibold text-[#064E3B] tabular-nums">{pctFmt(g.share)}</span>
              </>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- โดนัทสถานะ ---------------- */

function StatusDonut({
  title,
  icon,
  rows,
  statuses,
  amountOf = (d) => d.totalAmount,
  valueNote,
  onPick,
  note,
  onNote,
}: {
  title: string;
  icon: typeof PieIcon;
  rows: DeliveryRow[];
  statuses: { key: string; color: string; match: (d: DeliveryRow) => boolean }[];
  amountOf?: (d: DeliveryRow, key: string) => number;
  valueNote?: string;
  onPick: (key: string) => void;
  note?: string | null;
  onNote?: () => void;
}) {
  const data = statuses
    .map((s) => {
      const list = rows.filter(s.match);
      return { ...s, count: list.length, amount: list.reduce((a, d) => a + amountOf(d, s.key), 0) };
    })
    .filter((s) => s.count > 0);
  const total = data.reduce((a, s) => a + s.count, 0);
  return (
    <section className={card} aria-label={title}>
      <CardTitle icon={icon} title={title} />
      {total === 0 ? (
        <Empty />
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative size-40 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="count" nameKey="key" innerRadius="64%" outerRadius="100%" paddingAngle={2} isAnimationActive={false} cursor="pointer" onClick={(_, i) => onPick(data[i].key)}>
                  {data.map((s) => (
                    <Cell key={s.key} fill={s.color} stroke="#fff" />
                  ))}
                </Pie>
                <Tooltip formatter={(v, n) => [`${int.format(Number(v))} รายการ`, n]} contentStyle={{ borderRadius: 12, borderColor: C.border, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{int.format(total)}</span>
              <span className="text-[11px] text-[#64748B]">รายการ</span>
            </div>
          </div>
          <ul className="w-full min-w-0 flex-1 space-y-1.5">
            {data.map((s) => (
              <li key={s.key}>
                <button type="button" onClick={() => onPick(s.key)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[#F4F7F6]">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate font-medium text-[#0F172A]">{s.key}</span>
                  <span className="text-xs text-[#64748B] tabular-nums">{int.format(s.count)} รายการ</span>
                  <span className="w-28 text-right font-semibold text-[#0F172A] tabular-nums">{formatBahtExact(s.amount)}</span>
                </button>
              </li>
            ))}
            {valueNote && <li className="px-2 text-[11px] text-[#94A3B8]">{valueNote}</li>}
            {note && (
              <li>
                <button type="button" onClick={onNote} className="px-2 text-xs font-medium text-slate-600 underline decoration-dashed underline-offset-4 hover:text-[#007F5F]">
                  {note}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}

function CardTitle({ icon: Icon, title }: { icon: typeof PieIcon; title: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-[#0F172A]">
      <Icon className="size-[18px] text-[#007F5F]" aria-hidden /> {title}
    </h2>
  );
}

function Empty({ text = "ยังไม่มีข้อมูลในช่วงที่เลือก" }: { text?: string }) {
  return <p className="grid h-32 place-items-center rounded-xl border border-dashed border-[#E2E8F0] text-sm text-[#94A3B8]">{text}</p>;
}
