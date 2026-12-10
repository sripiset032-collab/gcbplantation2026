"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CategoryDatum } from "@/lib/dashboard";
import { formatBaht, formatBahtCompact, formatPercent } from "@/lib/format";

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload: CategoryDatum }>;
}

function CategoryTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-900">{d.category}</p>
      <p className="tabular-nums text-slate-700">
        รวม {formatBaht(d.amount)} ({formatPercent(d.share)})
      </p>
      <p className="tabular-nums text-slate-500">แปลงย่อย {formatBaht(d.subPlotAmount)}</p>
      <p className="tabular-nums text-slate-500">ส่วนกลาง {formatBaht(d.overheadAmount)}</p>
    </div>
  );
}

export function CostCategoryChart({ data }: { data: CategoryDatum[] }) {
  const hasData = data.some((d) => d.amount > 0);

  if (!hasData) {
    return (
      <p className="grid h-64 place-items-center text-sm text-slate-400">ยังไม่มีการบันทึกค่าใช้จ่าย</p>
    );
  }

  return (
    <div className="space-y-4">
      <div style={{ height: Math.max(256, data.length * 36 + 24) }} role="img" aria-label="กราฟต้นทุนแยกตามหมวดค่าใช้จ่าย">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke="#e2e8f0" />
            <XAxis
              type="number"
              tickFormatter={(v: number) => formatBahtCompact(v)}
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="category"
              width={118}
              tick={{ fontSize: 12, fill: "#334155" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CategoryTooltip />} cursor={{ fill: "#f1f5f9" }} />
            <Bar isAnimationActive={false} dataKey="amount" name="ต้นทุน" fill="var(--color-series-actual)" radius={[0, 4, 4, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <table className="w-full text-xs">
        <caption className="sr-only">ต้นทุนแยกตามหมวด</caption>
        <tbody className="divide-y divide-slate-100">
          {data.map((d) => (
            <tr key={d.category}>
              <th scope="row" className="py-1.5 text-left font-normal text-slate-600">
                <Link href={`/expenses?category=${encodeURIComponent(d.category)}`} className="underline decoration-slate-300 decoration-dashed underline-offset-4 hover:text-emerald-700">
                  {d.category}
                </Link>
              </th>
              <td className="py-1.5 text-right tabular-nums text-slate-900">{formatBaht(d.amount)}</td>
              <td className="w-14 py-1.5 text-right tabular-nums text-slate-500">{formatPercent(d.share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
