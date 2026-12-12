"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { BarChart3, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ActivityEntry } from "@/lib/activities";
import { perfBySubPlot, planVsActualSeries } from "@/lib/activity-dashboard";
import { num, pct } from "@/components/activities/act-format";

const PLAN = "#0EA5E9";
const ACTUAL = "#10B981";
const BORDER = "#E2E8F0";

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F4F7F6] p-0.5 text-xs">
      {options.map(([k, l]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={clsx("rounded-md px-2.5 py-1 font-medium", value === k ? "bg-white text-[#064E3B] shadow-sm" : "text-[#64748B]")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** Step 29: แผน (ฟ้า) เทียบ จริง (เขียว) — แยกหน่วยไร่ / จำนวนงาน ไม่รวมกัน */
export function ActivityCharts({
  entries,
  today,
  from,
  to,
  onPlot,
}: {
  entries: ActivityEntry[];
  today: string;
  from: string;
  to: string;
  onPlot: (subPlotId: string) => void;
}) {
  const [mode, setMode] = useState<"week" | "month">("week");
  const [unit, setUnit] = useState<"rai" | "count">("rai");
  const series = useMemo(() => planVsActualSeries(entries, mode, today, from, to), [entries, mode, today, from, to]);
  const plots = useMemo(() => perfBySubPlot(entries).slice(0, 12), [entries]);
  const empty = series.every((p) => p.planRai === 0 && p.actualRai === 0 && p.planCount === 0 && p.doneCount === 0);

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 lg:col-span-3">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
            <BarChart3 className="size-5 text-[#007F5F]" aria-hidden /> แผน vs ผลงานจริง
          </h2>
          <div className="flex flex-wrap gap-2">
            <Seg label="ช่วงเวลา" value={mode} onChange={setMode} options={[["week", "รายสัปดาห์"], ["month", "รายเดือน"]]} />
            <Seg label="หน่วย" value={unit} onChange={setUnit} options={[["rai", "ไร่"], ["count", "จำนวนงาน"]]} />
          </div>
        </header>
        {empty ? (
          <p className="grid h-64 place-items-center rounded-xl bg-slate-50 text-sm text-[#64748B]">ยังไม่มีข้อมูลแผนหรือผลงานในช่วงนี้</p>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 4, right: 4, left: -12, bottom: 0 }} barGap={2}>
                <CartesianGrid stroke={BORDER} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={{ stroke: BORDER }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={false} allowDecimals={unit === "rai"} />
                <Tooltip
                  formatter={(v, name) => [`${num(Number(v))} ${unit === "rai" ? "ไร่" : "งาน"}`, String(name)]}
                  labelFormatter={(l) => (mode === "week" ? `สัปดาห์เริ่ม ${l}` : String(l))}
                  contentStyle={{ borderRadius: 12, borderColor: BORDER, fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey={unit === "rai" ? "planRai" : "planCount"} name={unit === "rai" ? "แผน (ไร่ ตามวันแผน)" : "งานตามแผน"} fill={PLAN} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                <Bar dataKey={unit === "rai" ? "actualRai" : "doneCount"} name={unit === "rai" ? "ทำจริง (ไร่ ตามวันทำ)" : "งานที่เสร็จ"} fill={ACTUAL} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-[11px] text-[#94A3B8]">ไม่รวมเก็บเกี่ยวอัตโนมัติจากใบส่งมอบ (ไม่มีแผน) · S-Curve จะเพิ่มเมื่อมีแผนฐาน (Baseline) ที่อนุมัติแล้ว</p>
      </section>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 lg:col-span-2">
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
            <Target className="size-5 text-[#007F5F]" aria-hidden /> ผลงานรายแปลงย่อย (ไร่)
          </h2>
          <span className="text-[11px] text-[#94A3B8]">กดแถบเพื่อดูรายการ</span>
        </header>
        {plots.length === 0 ? (
          <p className="grid h-64 place-items-center rounded-xl bg-slate-50 text-sm text-[#64748B]">ยังไม่มีแปลงที่มีไร่ตามแผน</p>
        ) : (
          <ul className="space-y-2.5">
            {plots.map((p) => {
              const max = Math.max(p.planRai, p.actualRai, 0.0001);
              return (
                <li key={p.subPlotId}>
                  <button type="button" onClick={() => onPlot(p.subPlotId)} className="w-full text-left">
                    <span className="flex justify-between text-xs">
                      <span className="truncate font-medium text-[#0F172A]">{p.name}</span>
                      <span className="text-[#64748B] tabular-nums">
                        {num(p.actualRai)}/{num(p.planRai)} ไร่ · <b className={(p.achievement ?? 0) >= 100 ? "text-[#007F5F]" : "text-[#0F172A]"}>{pct(p.achievement)}</b>
                      </span>
                    </span>
                    <span className="mt-1 block space-y-0.5">
                      <span className="block h-1.5 rounded-full bg-[#0EA5E9]/80" style={{ width: `${(p.planRai / max) * 100}%` }} />
                      <span className="block h-1.5 rounded-full bg-[#10B981]" style={{ width: `${(p.actualRai / max) * 100}%` }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
