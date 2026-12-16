"use client";

import { useState } from "react";
import { Leaf, Tag } from "lucide-react";
import type { ProductRow } from "@/lib/executive";
import { formatBaht, formatBahtCompact, formatTonNumber } from "@/lib/format";
import { C, NA, pct, Section } from "@/components/executive/ui";

type Mode = "tons" | "revenue";

/** จำนวนตันเทียบแผน ราย Product — grouped bars plan (outline) vs actual (solid). */
export function ProductChart({ rows, label, report = false }: { rows: ProductRow[]; label: string; report?: boolean }) {
  const [mode, setMode] = useState<Mode>("tons");
  const pick = (r: ProductRow) => (mode === "tons" ? { plan: r.planTons, actual: r.actualTons } : { plan: r.planRevenue, actual: r.actualRevenue });
  const fmt = (v: number) => (mode === "tons" ? formatTonNumber(v) : formatBahtCompact(v));
  const W = report ? 380 : 380;
  const H = report ? 88 : 190;
  const pad = { l: 8, r: 8, t: report ? 13 : 18, b: report ? 15 : 22 };
  const max = Math.max(1, ...rows.flatMap((r) => [pick(r).plan, pick(r).actual]));
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const gw = (W - pad.l - pad.r) / rows.length;
  const bw = Math.min(report ? 30 : 40, gw * 0.3);
  const fs = report ? 9 : 11;
  const main = rows[0];

  return (
    <Section
      title={mode === "tons" ? "จำนวนตันเทียบแผน ราย Product" : "รายได้เทียบแผน ราย Product"}
      hint={`(${label})`}
      icon={Leaf}
      report={report}
      right={
        report ? (
          <Legend report />
        ) : (
          <div className="flex items-center gap-2">
            <Legend />
            <div className={`flex rounded-full p-0.5 text-[11px] ring-1 ${C.headLight ? "bg-white/70 ring-emerald-200" : "bg-white/15 ring-white/20"}`}>
              {(["tons", "revenue"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-full px-2 py-0.5 font-semibold transition ${mode === m ? "bg-white text-[#064E3B]" : C.headLight ? "text-[#0B5E43]/80" : "text-white/85 hover:text-white"}`}
                >
                  {m === "tons" ? "ตัน" : "รายได้"}
                </button>
              ))}
            </div>
          </div>
        )
      }
    >
      <div className={`grid items-center ${report ? "grid-cols-[1fr_118px] gap-2" : "gap-4 sm:grid-cols-[1fr_190px]"}`}>
        <div className="chart-container">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="กราฟแผนเทียบจริงราย Product">
            <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#B7C4BE" />
            {rows.map((r, i) => {
              const v = pick(r);
              const cx = pad.l + gw * i + gw / 2;
              return (
                <g key={r.product}>
                  <rect x={cx - bw - 2} y={y(v.plan)} width={bw} height={Math.max(0, y(0) - y(v.plan))} rx={4} fill="#F2FAF5" stroke="#7FCBA0" strokeWidth={1.5}>
                    <title>{`${r.product} แผน ${fmt(v.plan)}`}</title>
                  </rect>
                  <rect x={cx + 2} y={y(v.actual)} width={bw} height={Math.max(0, y(0) - y(v.actual))} rx={4} fill={C.bright}>
                    <title>{`${r.product} จริง ${fmt(v.actual)}`}</title>
                  </rect>
                  <text x={cx - bw / 2 - 2} y={y(v.plan) - 4} textAnchor="middle" fontSize={fs} fill={C.sub}>
                    {fmt(v.plan)}
                  </text>
                  <text x={cx + bw / 2 + 2} y={y(v.actual) - 4} textAnchor="middle" fontSize={fs} fontWeight={700} fill={C.text}>
                    {fmt(v.actual)}
                  </text>
                  <text x={cx} y={H - (report ? 4 : 6)} textAnchor="middle" fontSize={fs} fill={C.text}>
                    {r.product}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <ul className={report ? "space-y-1" : "space-y-2"}>
          {rows.map((r) => {
            const v = pick(r);
            const ach = v.plan > 0 ? (v.actual / v.plan) * 100 : null;
            return (
              <li key={r.product} className={`border-b border-dashed last:border-0 ${report ? "pb-0.5" : "pb-1.5"}`} style={{ borderColor: C.border }}>
                <p className={`font-bold ${report ? "text-[10.5px] leading-tight" : "text-sm"}`} style={{ color: C.text }}>
                  {r.product}
                </p>
                <p className={`tabular-nums ${report ? "text-[9px] leading-tight" : "text-xs"}`} style={{ color: C.sub }}>
                  {mode === "tons" ? `${formatTonNumber(v.actual)} ตัน` : formatBaht(v.actual)}
                  {ach !== null && <b style={{ color: C.emerald }}> ({pct(ach)})</b>}
                  {v.plan > 0 && !report && ` · เหลือ ${mode === "tons" ? `${formatTonNumber(Math.max(0, v.plan - v.actual))} ตัน` : formatBaht(Math.max(0, v.plan - v.actual))}`}
                  {mode === "tons" && r.actualRevenue > 0 && !report && ` · ${formatBaht(r.actualRevenue)}`}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
      <div
        className={`${report ? "mt-1" : "mt-2"} flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl ${report ? "px-2 py-0.5 text-[9.5px]" : "px-3 py-2 text-[12.5px]"}`}
        style={{ background: "linear-gradient(90deg, #E9F7EF, #F7FBF9)", color: C.text }}
      >
        <Tag className={report ? "size-3" : "size-4"} style={{ color: C.emerald }} aria-hidden />
        <b>ราคาขายเฉลี่ย:</b>
        {rows
          .filter((r) => r.avgPrice !== null || r.targetPrice !== null)
          .map((r) => (
            <span key={r.product} className="tabular-nums">
              {r.product} <b style={{ color: r.avgPrice !== null && r.targetPrice !== null && r.avgPrice >= r.targetPrice ? C.emerald : C.text }}>{r.avgPrice === null ? NA : `${formatBaht(r.avgPrice)}/ตัน`}</b>
              <span style={{ color: C.sub }}> (แผน {r.targetPrice === null ? NA : formatBaht(r.targetPrice)})</span>
            </span>
          ))}
        {main && rows.every((r) => r.avgPrice === null && r.targetPrice === null) && <span style={{ color: C.sub }}>ยังไม่มีการขายในช่วงนี้</span>}
      </div>
    </Section>
  );
}

function Legend({ report = false }: { report?: boolean }) {
  return (
    <span className={`flex items-center gap-2 rounded-full bg-white px-2 py-0.5 font-semibold ${report ? "text-[9px]" : "text-[11px]"}`} style={{ color: C.text }}>
      <span className="inline-flex items-center gap-1">
        <span className="size-2.5 rounded-sm border-[1.5px] bg-[#F2FAF5]" style={{ borderColor: "#7FCBA0" }} aria-hidden /> แผน
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2.5 rounded-sm" style={{ background: C.bright }} aria-hidden /> จริง
      </span>
    </span>
  );
}
