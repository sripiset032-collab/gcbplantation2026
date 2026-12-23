"use client";

import { useState } from "react";
import { formatThaiShortDate } from "@/lib/format";
import { MOISTURE, moistureClass, type MoisturePoint } from "@/lib/soil-moisture";

const W = 380;
const H = 190;
const PAD = { l: 30, r: 14, t: 12, b: 24 };

/** Index over the past year, one point per satellite pass. */
export function MoistureChart({ points, lastCutDate }: { points: MoisturePoint[]; lastCutDate: string | null }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return null;
  const t = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
  const t0 = t(points[0].date);
  const t1 = t(points[points.length - 1].date);
  const x = (d: string) => PAD.l + ((t(d) - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / 100) * (H - PAD.t - PAD.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.index).toFixed(1)}`).join("");
  const last = points[points.length - 1];
  const hp = hover === null ? null : points[hover];
  const cut = lastCutDate && t(lastCutDate) > t0 && t(lastCutDate) <= t1 ? lastCutDate.slice(0, 10) : null;

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i;
    });
    setHover(best);
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y"
        role="img"
        aria-label={`ดัชนีความชื้นย้อนหลัง ล่าสุด ${last.index}`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 20, 40, 60, 80, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={v ? "#e7e7e7" : "#c2c2c2"} />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#666666">
              {v}
            </text>
          </g>
        ))}
        {cut && (
          <g>
            <line x1={x(cut)} x2={x(cut)} y1={PAD.t} y2={H - PAD.b} stroke="#666666" strokeDasharray="3 3" />
            <text x={x(cut) + (x(cut) > W - 70 ? -4 : 4)} y={PAD.t + 9} textAnchor={x(cut) > W - 70 ? "end" : "start"} fontSize="11" fill="#666666">
              ตัดล่าสุด
            </text>
          </g>
        )}
        <path d={line} fill="none" stroke="#1f5fae" strokeWidth="2" strokeLinejoin="round" />
        {hp && <line x1={x(hp.date)} x2={x(hp.date)} y1={PAD.t} y2={H - PAD.b} stroke="#9c9c9c" />}
        <circle cx={x((hp ?? last).date)} cy={y((hp ?? last).index)} r="4.5" fill="#1f5fae" stroke="#ffffff" strokeWidth="2" />
        <text x={PAD.l} y={H - 6} fontSize="11" fill="#666666">
          {formatThaiShortDate(points[0].date)}
        </text>
        <text x={W - PAD.r} y={H - 6} textAnchor="end" fontSize="11" fill="#666666">
          {formatThaiShortDate(last.date)}
        </text>
      </svg>
      {hp && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs whitespace-nowrap shadow"
          style={{ left: `${Math.min(82, Math.max(18, (x(hp.date) / W) * 100))}%` }}
        >
          <b className="text-slate-900">
            {hp.index} · {MOISTURE[moistureClass(hp.index)].label}
          </b>
          <br />
          <span className="text-slate-500">
            {formatThaiShortDate(hp.date)} {hp.orbit === "D" ? "เช้ามืด" : "ช่วงเย็น"}
          </span>
        </div>
      )}
    </div>
  );
}
