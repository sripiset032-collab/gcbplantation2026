"use client";

import { useState } from "react";
import { ChartLine } from "lucide-react";
import type { TrendMonth } from "@/lib/executive";
import { formatBaht, formatBahtCompact } from "@/lib/format";
import { C, Section } from "@/components/executive/ui";

const PROFIT = "#B8901F";

function niceMax(v: number): number {
  if (v <= 0) return 1000;
  const raw = v / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * p >= raw) ?? 10;
  return step * p * 4;
}

/**
 * แนวโน้มรายได้และต้นทุนรายเดือน — one baht axis: cost = bars, revenue = line,
 * profit = dashed line (optional). Months with no data are gaps labelled N/A.
 */
export function TrendChart({ months, showProfit, report = false }: { months: TrendMonth[]; showProfit: boolean; report?: boolean }) {
  const [on, setOn] = useState({ revenue: true, cost: true, profit: showProfit });
  const [hover, setHover] = useState<number | null>(null);

  const W = report ? 520 : 600;
  const H = report ? 112 : 230;
  const pad = { l: 46, r: 14, t: report ? 14 : 16, b: report ? 18 : 24 };
  const vals = months.flatMap((m) => [on.revenue ? m.revenue : null, on.cost ? m.cost : null, on.profit ? m.profit : null]).filter((v): v is number => v !== null);
  const minV = Math.min(0, ...vals);
  const maxV = niceMax(Math.max(0, ...vals));
  const lo = minV < 0 ? -niceMax(-minV) : 0;
  const y = (v: number) => pad.t + ((maxV - v) / (maxV - lo)) * (H - pad.t - pad.b);
  const bw = (W - pad.l - pad.r) / months.length;
  const x = (i: number) => pad.l + bw * i + bw / 2;
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((maxV - lo) * i) / 4);

  const path = (pick: (m: TrendMonth) => number | null) => {
    let d = "";
    let pen = false;
    months.forEach((m, i) => {
      const v = pick(m);
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const lastIdx = (() => {
    for (let i = months.length - 1; i >= 0; i--) if (months[i].revenue !== null) return i;
    return -1;
  })();
  const fs = report ? 9 : 11;
  const legend = [
    { key: "revenue" as const, label: "รายได้", color: C.emerald, line: true },
    { key: "cost" as const, label: "ต้นทุน", color: C.costBar, line: false },
    ...(showProfit ? [{ key: "profit" as const, label: "กำไร", color: PROFIT, line: true, dashed: true }] : []),
  ];

  return (
    <Section
      title="แนวโน้มรายได้และต้นทุนรายเดือน"
      hint="(6 เดือนล่าสุด)"
      icon={ChartLine}
      report={report}
      right={
        <div className="flex items-center gap-1">
          {legend.map((l) => (
            <button
              key={l.key}
              type="button"
              disabled={report}
              onClick={() => setOn((s) => ({ ...s, [l.key]: !s[l.key] }))}
              aria-pressed={on[l.key]}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ring-1 transition ${C.headLight ? "bg-white/80 ring-emerald-200" : "bg-white/15 ring-white/20"} ${report ? "text-[9px]" : "text-[11px] hover:bg-white/25"} ${on[l.key] ? "" : "opacity-45 line-through"}`}
            >
              {l.line ? (
                <svg width="16" height="8" aria-hidden>
                  <line x1="1" y1="4" x2="15" y2="4" stroke={C.headLight ? C.headText : "white"} strokeWidth="2" strokeDasharray={"dashed" in l ? "3 2" : undefined} />
                  <circle cx="8" cy="4" r="2.5" fill={l.color} stroke="white" strokeWidth="1" />
                </svg>
              ) : (
                <span className="size-2.5 rounded-sm ring-1 ring-white" style={{ background: l.color }} aria-hidden />
              )}
              {l.label}
            </button>
          ))}
        </div>
      }
    >
      <div className={`chart-container relative ${report ? "" : "overflow-x-auto"}`}>
        <svg viewBox={`0 0 ${W} ${H}`} className={`block h-auto w-full ${report ? "" : "min-w-[460px]"}`} role="img" aria-label="กราฟรายได้และต้นทุนรายเดือน" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#B7C4BE" : "#E8EEEB"} strokeWidth={1} />
              <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize={fs} fill={C.sub}>
                {formatBahtCompact(t)}
              </text>
            </g>
          ))}
          {months.map((m, i) => {
            const na = m.revenue === null && m.cost === null;
            const barW = Math.min(report ? 26 : 34, bw * 0.42);
            return (
              <g key={m.key}>
                {hover === i && <rect x={pad.l + bw * i + 2} y={pad.t} width={bw - 4} height={H - pad.t - pad.b} rx={6} fill="#ECF7F1" />}
                {on.cost && m.cost !== null && m.cost > 0 && (
                  <rect x={x(i) - barW / 2} y={y(m.cost)} width={barW} height={Math.max(1, y(0) - y(m.cost))} rx={4} fill={C.costBar} opacity={0.85} />
                )}
                <text x={x(i)} y={H - (report ? 5 : 7)} textAnchor="middle" fontSize={fs} fill={C.text}>
                  {m.label}
                  {m.partial ? "*" : ""}
                </text>
                {na && (
                  <text x={x(i)} y={y(0) - 6} textAnchor="middle" fontSize={fs - 1} fill="#9AA8B3">
                    N/A
                  </text>
                )}
                {!report && <rect x={pad.l + bw * i} y={0} width={bw} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${m.label}`} />}
              </g>
            );
          })}
          {on.profit && <path d={path((m) => m.profit)} fill="none" stroke={PROFIT} strokeWidth={2} strokeDasharray="5 4" pointerEvents="none" />}
          {on.revenue && <path d={path((m) => m.revenue)} fill="none" stroke={C.emerald} strokeWidth={2.5} pointerEvents="none" />}
          {on.revenue &&
            months.map((m, i) =>
              m.revenue === null ? null : (
                <circle key={m.key} cx={x(i)} cy={y(m.revenue)} r={report ? 3.5 : 4.5} fill="white" stroke={C.emerald} strokeWidth={2} pointerEvents="none" />
              ),
            )}
          {/* selective direct labels on the latest month */}
          {lastIdx >= 0 && on.revenue && months[lastIdx].revenue !== null && (
            <Label x={x(lastIdx)} y={y(months[lastIdx].revenue!) - 12} text={formatBahtCompact(months[lastIdx].revenue!)} fill={C.emerald} W={W} fs={fs} />
          )}
          {lastIdx >= 0 && on.cost && months[lastIdx].cost !== null && months[lastIdx].cost! > 0 && (
            <Label x={x(lastIdx) + 34} y={y(months[lastIdx].cost!) + 4} text={formatBahtCompact(months[lastIdx].cost!)} fill="#4D6278" W={W} fs={fs} />
          )}
        </svg>
        {hover !== null && !report && <Tip m={months[hover]} left={(x(hover) / W) * 100} showProfit={showProfit} />}
      </div>
      {!report && (
        <p className="mt-1 text-[11px]" style={{ color: C.sub }}>
          * เดือนปัจจุบันนับถึงวันที่รายงาน · N/A = ยังไม่มีข้อมูลในเดือนนั้น
        </p>
      )}
    </Section>
  );
}

function Label({ x, y, text, fill, W, fs }: { x: number; y: number; text: string; fill: string; W: number; fs: number }) {
  const w = text.length * (fs * 0.62) + 12;
  const cx = Math.min(W - w / 2 - 2, x);
  return (
    <g pointerEvents="none">
      <rect x={cx - w / 2} y={y - fs} width={w} height={fs + 8} rx={5} fill={fill} />
      <text x={cx} y={y + 1} textAnchor="middle" fontSize={fs} fontWeight={700} fill="white">
        {text}
      </text>
    </g>
  );
}

function Tip({ m, left, showProfit }: { m: TrendMonth; left: number; showProfit: boolean }) {
  const v = (x: number | null) => (x === null ? "N/A" : formatBaht(x));
  return (
    <div
      className="pointer-events-none absolute top-2 z-10 w-44 -translate-x-1/2 rounded-xl border bg-white/95 p-2.5 text-xs shadow-lg backdrop-blur"
      style={{ left: `clamp(90px, ${left}%, calc(100% - 90px))`, borderColor: C.border }}
    >
      <p className="mb-1 font-bold" style={{ color: C.text }}>
        {m.label} {m.key.slice(0, 4) === "" ? "" : Number(m.key.slice(0, 4)) + 543}
        {m.partial ? " (ถึงวันที่รายงาน)" : ""}
      </p>
      <Row c={C.emerald} k="รายได้" v={v(m.revenue)} />
      <Row c={C.costBar} k="ต้นทุน" v={v(m.cost)} />
      {showProfit && <Row c={PROFIT} k="กำไร" v={v(m.profit)} />}
      <Row c="#CBD5D1" k="ส่งมอบ" v={m.tons === null ? "N/A" : `${m.tons.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน`} />
    </div>
  );
}

function Row({ c, k, v }: { c: string; k: string; v: string }) {
  return (
    <p className="flex items-center gap-1.5 py-0.5">
      <span className="size-2 rounded-full" style={{ background: c }} aria-hidden />
      <span style={{ color: C.sub }}>{k}</span>
      <span className="ml-auto font-semibold tabular-nums" style={{ color: C.text }}>
        {v}
      </span>
    </p>
  );
}
