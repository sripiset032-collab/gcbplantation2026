import Link from "next/link";
import clsx from "clsx";
import { ChartColumnBig, Layers, PackageCheck, Target, Truck, Wallet } from "lucide-react";
import type { CategoryDatum } from "@/lib/dashboard";
import type { MonthPoint } from "@/lib/dashboard-trends";
import type { MonthCompare } from "@/lib/sales-targets";
import { formatBaht, formatBahtCompact, formatNumber, formatPercent, formatTonNumber, percentOf } from "@/lib/format";

const SLOTS = ["#257de0", "#f2a600", "#f47230", "#6a4ce2", "#5bb04a"];
const OTHER = "#cbd5e1";

export function Panel({
  icon: Icon,
  title,
  action,
  className,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={clsx("min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm", className)}>
      <header className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon className="size-5 text-emerald-600" />
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** ต้นทุนแยกตามหมวด: stacked bar + list + total box */
export function CostCategoryPanel({ categories, total, href }: { categories: CategoryDatum[]; total: number; href: string }) {
  const spend = categories.filter((c) => c.amount > 0);
  const mix = [
    ...spend.slice(0, SLOTS.length).map((c, i) => ({ name: c.category, amount: c.amount, color: SLOTS[i] })),
    ...(spend.length > SLOTS.length ? [{ name: "อื่นๆ", amount: spend.slice(SLOTS.length).reduce((a, c) => a + c.amount, 0), color: OTHER }] : []),
  ];
  const sum = mix.reduce((a, m) => a + m.amount, 0);
  return (
    <Panel icon={Layers} title="ต้นทุนแยกตามหมวด" action={<Link href={href} className="text-xs text-emerald-700 hover:underline">ดูทั้งหมด →</Link>}>
      {sum === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีค่าใช้จ่าย</p>
      ) : (
        <>
          <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="สัดส่วนต้นทุนแยกตามหมวด">
            {mix.map((m) => (
              <div key={m.name} style={{ width: `${(m.amount / sum) * 100}%`, background: m.color }} title={`${m.name} ${formatBaht(m.amount)}`} />
            ))}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
            <ul className="space-y-1.5 text-sm">
              {mix.map((m) => (
                <li key={m.name} className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: m.color }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-slate-700">{m.name}</span>
                  <span className="font-medium tabular-nums text-slate-900">{formatBaht(m.amount)}</span>
                  <span className="w-12 text-right text-xs tabular-nums text-slate-400">{formatPercent((m.amount / sum) * 100)}</span>
                </li>
              ))}
            </ul>
            <div className="grid place-content-center rounded-xl bg-emerald-50 px-5 py-4 text-center">
              <Wallet className="mx-auto size-7 text-emerald-700" aria-hidden />
              <p className="mt-1 text-xs text-slate-600">ต้นทุนรวม</p>
              <p className="text-xl font-bold tabular-nums text-emerald-900">{formatBaht(total)}</p>
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}

function niceTop(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const f = v / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

/** แนวโน้มรายได้ (เส้น) และต้นทุน (แท่ง) 6 เดือน */
export function TrendPanel({ months }: { months: MonthPoint[] }) {
  const top = niceTop(Math.max(...months.map((m) => Math.max(m.revenue, m.cost)), 1));
  const W = 440;
  const H = 230;
  const L = 52;
  const B = 24;
  const T = 30;
  const plotW = W - L - 8;
  const plotH = H - B - T;
  const slot = plotW / months.length;
  const y = (v: number) => T + plotH - (v / top) * plotH;
  const x = (i: number) => L + slot * i + slot / 2;
  const line = months.map((m, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(m.revenue).toFixed(1)}`).join(" ");
  const last = months.length - 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  return (
    <Panel
      icon={ChartColumnBig}
      title="แนวโน้มรายได้และต้นทุนรายเดือน"
      action={
        <span className="flex gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="h-0.5 w-4 rounded bg-[#1f5a2e]" />รายได้</span>
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-200" />ต้นทุน</span>
        </span>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="กราฟรายได้และต้นทุนรายเดือน">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - 8} y1={y(t)} y2={y(t)} stroke="#eef2f0" />
            <text x={L - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#94a3b8">{t === 0 ? "0" : formatBahtCompact(t)}</text>
          </g>
        ))}
        {months.map((m, i) => (
          <g key={m.key}>
            <title>{`${m.label}: รายได้ ${formatBaht(m.revenue)} · ต้นทุน ${formatBaht(m.cost)}`}</title>
            <rect x={x(i) - slot * 0.28} y={y(m.cost)} width={slot * 0.56} height={Math.max(0, T + plotH - y(m.cost))} rx="4" fill={i === last ? "#86efac" : "#bbf7d0"} />
            <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill={i === last ? "#14532d" : "#64748b"} fontWeight={i === last ? 600 : 400}>{m.label}</text>
          </g>
        ))}
        <path d={line} fill="none" stroke="#1f5a2e" strokeWidth="2" strokeLinejoin="round" />
        {months.map((m, i) => (
          <circle key={m.key} cx={x(i)} cy={y(m.revenue)} r="4" fill="#fff" stroke="#1f5a2e" strokeWidth="2" />
        ))}
        {(() => {
          const lx = Math.min(x(last), W - 50);
          const ly = Math.max(y(months[last].revenue) - 34, 2);
          return (
            <g>
              <rect x={lx - 46} y={ly} width="92" height="26" rx="6" fill="#1f5a2e" />
              <text x={lx} y={ly + 11} textAnchor="middle" fontSize="9" fill="#d1fae5">รายได้เดือนนี้</text>
              <text x={lx} y={ly + 22} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{formatBaht(months[last].revenue)}</text>
            </g>
          );
        })()}
      </svg>
    </Panel>
  );
}

/** วงกลมสถานะการส่งมอบ */
export function DeliveryDonut({ target, delivered, caption }: { target: number; delivered: number; caption: string }) {
  const pct = target > 0 ? Math.min(100, percentOf(delivered, target)) : 0;
  const r = 62;
  const c = 2 * Math.PI * r;
  const left = Math.max(0, target - delivered);
  return (
    <Panel icon={Truck} title="สถานะการส่งมอบ">
      <div className="flex flex-wrap items-center justify-center gap-5">
        <div className="relative size-40 shrink-0">
          <svg viewBox="0 0 160 160" className="size-40" role="img" aria-label={`ส่งมอบ ${formatPercent(pct)} ของเป้าหมาย`}>
            <circle cx="80" cy="80" r={r} fill="none" stroke="#e5e7eb" strokeWidth="16" />
            <circle cx="80" cy="80" r={r} fill="none" stroke="#15803d" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 80 80)" />
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <Truck className="mx-auto size-5 text-emerald-700" aria-hidden />
            <span className="text-2xl font-bold tabular-nums text-slate-900">{target > 0 ? formatPercent(pct) : "—"}</span>
            <span className="text-[11px] text-slate-500">ของเป้าหมาย</span>
          </div>
        </div>
        <dl className="space-y-3 text-sm">
          <div className="flex items-center gap-2.5">
            <Target className="size-5 text-emerald-600" aria-hidden />
            <div><dt className="text-xs text-slate-500">เป้าหมายส่งมอบ</dt><dd className="font-bold tabular-nums text-slate-900">{target > 0 ? `${formatTonNumber(target)} ตัน` : "ยังไม่ตั้งเป้า"}</dd></div>
          </div>
          <div className="flex items-center gap-2.5">
            <Truck className="size-5 text-emerald-600" aria-hidden />
            <div><dt className="text-xs text-slate-500">ส่งมอบแล้ว</dt><dd className="font-bold tabular-nums text-slate-900">{formatTonNumber(delivered)} ตัน</dd></div>
          </div>
          <div className="flex items-center gap-2.5">
            <PackageCheck className="size-5 text-emerald-600" aria-hidden />
            <div><dt className="text-xs text-slate-500">คงเหลือ</dt><dd className="font-bold tabular-nums text-slate-900">{target > 0 ? `${formatTonNumber(left)} ตัน` : "—"}</dd></div>
          </div>
        </dl>
      </div>
      <p className="mt-3 text-center text-[11px] text-slate-400">{caption}</p>
    </Panel>
  );
}

/** กราฟแท่งราย Product: จริง vs แผน (เดือนนี้) */
export function ProductBars({
  title,
  icon,
  data,
  pick,
  fmt,
  compactFmt,
  footer,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  data: MonthCompare;
  pick: (r: MonthCompare["rows"][number]) => { actual: number; plan: number };
  fmt: (v: number) => string;
  compactFmt: (v: number) => string;
  footer?: React.ReactNode;
}) {
  const rows = ["หญ้าสดสับ", "หญ้าแห้ง", "หญ้าหมัก"].map(
    (p) =>
      data.rows.find((r) => r.product === p) ?? {
        product: p, targetTons: 0, actualTons: 0, targetAmount: 0, actualAmount: 0, cost: 0, targetPrice: null, avgPrice: null,
      },
  );
  const vals = rows.map((r) => ({ product: r.product, ...pick(r) }));
  const top = niceTop(Math.max(1, ...vals.map((v) => Math.max(v.actual, v.plan))));
  return (
    <Panel
      icon={icon}
      title={title}
      action={
        <span className="flex gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-100 ring-1 ring-emerald-300" />แผน</span>
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-gradient-to-t from-[#1f5a2e] to-emerald-500" />จริง</span>
        </span>
      }
    >
      <div className="relative h-52">
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-dashed border-slate-100" style={{ bottom: `${f * 100}%` }}>
            <span className="absolute -top-2 left-0 bg-white pr-1 text-[10px] tabular-nums text-slate-400">{f === 0 ? "" : compactFmt(f * top)}</span>
          </div>
        ))}
        <ul className="absolute inset-0 grid grid-cols-3 gap-4 pl-10">
          {vals.map((v) => {
            return (
              <li key={v.product} className="relative flex items-end justify-center gap-1.5" title={`${v.product}: จริง ${fmt(v.actual)} · แผน ${fmt(v.plan)}`}>
                {[
                  { k: "plan", val: v.plan, cls: "bg-emerald-100 ring-1 ring-inset ring-emerald-300" },
                  { k: "act", val: v.actual, cls: "bg-gradient-to-t from-[#1f5a2e] to-emerald-500" },
                ].map((b) => (
                  <div key={b.k} className="relative flex h-full w-[38%] max-w-14 flex-col justify-end">
                    <span className="mb-1 text-center text-[10px] font-semibold tabular-nums text-slate-600">{b.val > 0 ? compactFmt(b.val) : ""}</span>
                    <div className={clsx("w-full rounded-t-md", b.cls)} style={{ height: `${(b.val / top) * 100 * 0.86}%`, minHeight: b.val > 0 ? 3 : 0 }} />
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      </div>
      <ul className="mt-2 grid grid-cols-3 gap-4 pl-10 text-center">
        {vals.map((v) => {
          const pct = v.plan > 0 ? percentOf(v.actual, v.plan) : null;
          return (
            <li key={v.product}>
              <p className="text-sm font-medium text-slate-800">{v.product}</p>
              <p className="text-[11px] tabular-nums text-slate-500">
                {fmt(v.actual)}
                {pct !== null && (
                  <span className={clsx("ml-1 font-semibold", pct >= 100 ? "text-emerald-700" : pct >= 70 ? "text-amber-700" : "text-rose-700")}>
                    ({formatPercent(pct)})
                  </span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      {footer}
    </Panel>
  );
}

export const tonsCompact = (v: number) => `${formatNumber(v)}`;
