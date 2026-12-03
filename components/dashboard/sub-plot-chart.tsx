"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SubPlotChartDatum } from "@/lib/dashboard";
import { formatBaht, formatBahtCompact, formatNumber, formatPercent, percentOf } from "@/lib/format";

const SERIES = [
  { key: "actualRevenue", name: "รายได้จริง", color: "var(--color-series-actual)" },
  { key: "targetRevenue", name: "แผนรายได้", color: "var(--color-series-plan)" },
  { key: "totalCost", name: "ต้นทุนรวม", color: "var(--color-series-cost)" },
] as const;

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload: SubPlotChartDatum }>;
}

function SubPlotTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-slate-900">{d.label}</p>
      {SERIES.map((s) => (
        <p key={s.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
            {s.name}
          </span>
          <span className="tabular-nums text-slate-900">{formatBaht(d[s.key])}</span>
        </p>
      ))}
      <p className="mt-1.5 border-t border-slate-100 pt-1.5 tabular-nums text-slate-500">
        {formatNumber(d.deliveredTons)} / {formatNumber(d.targetTons)} ตัน
      </p>
    </div>
  );
}

export function SubPlotChart({ data }: { data: SubPlotChartDatum[] }) {
  if (!data.length) {
    return <p className="grid h-72 place-items-center text-sm text-slate-400">ยังไม่มีแปลงย่อย</p>;
  }

  const minWidth = Math.max(480, data.length * 110);

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <div className="h-80" style={{ minWidth }} role="img" aria-label="กราฟเปรียบเทียบรายได้จริง แผนรายได้ และต้นทุนรายแปลงย่อย">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: "#334155" }}
                axisLine={{ stroke: "#cbd5e1" }}
                tickLine={false}
                interval={0}
              />
              <YAxis
                tickFormatter={(v: number) => formatBahtCompact(v)}
                tick={{ fontSize: 11, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
                width={64}
              />
              <Tooltip content={<SubPlotTooltip />} cursor={{ fill: "#f1f5f9" }} />
              <Legend
                verticalAlign="top"
                align="right"
                itemSorter={null}
                iconType="square"
                iconSize={10}
                wrapperStyle={{ fontSize: 12, paddingBottom: 8, color: "#334155" }}
              />
              {SERIES.map((s) => (
                <Bar
                  key={s.key}
                  isAnimationActive={false}
                  dataKey={s.key}
                  name={s.name}
                  fill={s.color}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  stroke="#ffffff"
                  strokeWidth={1}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <ul className="flex flex-wrap gap-2" aria-label="ตันส่งมอบเทียบเป้าหมายรายแปลง">
        {data.map((d) => {
          const pct = percentOf(d.deliveredTons, d.targetTons);
          return (
            <li
              key={d.key}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600"
            >
              <span className="font-medium text-slate-800">{d.label}</span>
              <span className="tabular-nums">
                {formatNumber(d.deliveredTons)}/{formatNumber(d.targetTons)} ตัน
              </span>
              <span className="rounded-full bg-emerald-100 px-1.5 font-medium tabular-nums text-emerald-800">
                {formatPercent(pct)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
