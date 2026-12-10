"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import clsx from "clsx";
import type { SubPlotChartDatum } from "@/lib/dashboard";
import { formatBaht, formatNumber, formatTonNumber, formatPercent, percentOf } from "@/lib/format";
import { PlotLink } from "@/components/plots/plot-link";

type SortKey = "tons" | "revenue" | "cost" | "costPerRai" | "name";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "tons", label: "ตันส่งมอบ (มาก → น้อย)" },
  { key: "revenue", label: "รายได้ (มาก → น้อย)" },
  { key: "cost", label: "ต้นทุน (มาก → น้อย)" },
  { key: "costPerRai", label: "ต้นทุนต่อไร่ (มาก → น้อย)" },
  { key: "name", label: "ชื่อแปลง (ก → ฮ / A → Z)" },
];

const byName = (a: SubPlotChartDatum, b: SubPlotChartDatum) =>
  a.label.localeCompare(b.label, "th", { numeric: true, sensitivity: "base" });

const costPerRai = (d: SubPlotChartDatum) => (d.areaRai > 0 ? d.totalCost / d.areaRai : 0);

/** Each sub-plot's own performance: tons vs target, revenue, cost. */
export function SubPlotChart({ data }: { data: SubPlotChartDatum[] }) {
  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    data.forEach((d) => counts.set(d.group, (counts.get(d.group) ?? 0) + 1));
    return [...counts.entries()];
  }, [data]);

  const [group, setGroup] = useState<string>("");
  const [sort, setSort] = useState<SortKey>("tons");
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.filter((d) => (!group || d.group === group) && (!q || d.label.toLowerCase().includes(q)));
    const value: Record<Exclude<SortKey, "name">, (d: SubPlotChartDatum) => number> = {
      tons: (d) => d.deliveredTons,
      revenue: (d) => d.actualRevenue,
      cost: (d) => d.totalCost,
      costPerRai: costPerRai,
    };
    return [...list].sort((a, b) => (sort === "name" ? byName(a, b) : value[sort](b) - value[sort](a) || byName(a, b)));
  }, [data, group, sort, query]);

  if (!data.length) {
    return <p className="grid h-72 place-items-center text-sm text-slate-400">ยังไม่มีแปลงย่อย</p>;
  }

  const total = rows.reduce(
    (t, d) => ({
      rai: t.rai + d.areaRai,
      tons: t.tons + d.deliveredTons,
      revenue: t.revenue + d.actualRevenue,
      cost: t.cost + d.totalCost,
    }),
    { rai: 0, tons: 0, revenue: 0, cost: 0 },
  );

  return (
    <div className="space-y-3">
      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="เลือก Source">
          {[["", data.length] as [string, number], ...groups].map(([g, count]) => (
            <button
              key={g || "all"}
              type="button"
              onClick={() => setGroup(g)}
              aria-pressed={group === g}
              className={clsx(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                group === g
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-800",
              )}
            >
              {g || "ทุก Source"} <span className="tabular-nums opacity-75">({count})</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">ค้นหาแปลงย่อย</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาแปลง เช่น A1-1"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </label>
        <label className="sm:w-56">
          <span className="sr-only">เรียงตาม</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                เรียงตาม: {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="text-xs text-slate-500">
        {formatNumber(rows.length)} แปลง · {formatNumber(total.rai)} ไร่ · ส่งมอบ {formatTonNumber(total.tons)} ตัน · รายได้{" "}
        {formatBaht(total.revenue)} · ต้นทุน {formatBaht(total.cost)}
      </p>

      <ul className="max-h-[30rem] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200" aria-label="ผลงานรายแปลงย่อย">
        {rows.map((d) => {
          const hasTarget = d.targetTons > 0;
          const pct = percentOf(d.deliveredTons, d.targetTons);
          return (
            <li key={d.key} className="space-y-1.5 px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate">
                  <PlotLink id={d.key} name={d.label} className="font-semibold text-slate-900" />
                  <span className="ml-2 text-xs text-slate-500">
                    {groups.length > 1 && `${d.group} · `}
                    {formatNumber(d.areaRai)} ไร่
                  </span>
                </p>
                <p className="shrink-0 text-sm font-semibold tabular-nums text-emerald-800">{formatBaht(d.actualRevenue)}</p>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs tabular-nums text-slate-600">
                <span>
                  ส่งมอบ {formatTonNumber(d.deliveredTons)}
                  {hasTarget ? ` / ${formatTonNumber(d.targetTons)}` : ""} ตัน
                  {!hasTarget && <span className="text-slate-400"> · ยังไม่ตั้งเป้า</span>}
                </span>
                {hasTarget && <span className="font-semibold text-emerald-800">{formatPercent(pct)}</span>}
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                <div
                  className={clsx("h-full rounded-full", pct >= 100 ? "bg-emerald-600" : "bg-emerald-500")}
                  style={{ width: `${Math.min(100, hasTarget ? pct : 0)}%` }}
                />
              </div>
              <p className="text-xs tabular-nums text-slate-500">
                ต้นทุน {formatBaht(d.totalCost)}
                {d.areaRai > 0 && d.totalCost > 0 && <> · {formatBaht(costPerRai(d))}/ไร่</>}
                {d.targetRevenue > 0 && <> · แผนรายได้ {formatBaht(d.targetRevenue)}</>}
              </p>
            </li>
          );
        })}
        {!rows.length && <li className="px-3 py-8 text-center text-sm text-slate-400">ไม่พบแปลงที่ค้นหา</li>}
      </ul>
    </div>
  );
}
