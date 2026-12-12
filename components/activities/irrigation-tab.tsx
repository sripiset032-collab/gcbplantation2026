"use client";

import { useMemo } from "react";
import { Droplets, Fuel, Gauge, Layers, Target, Timer, Waves } from "lucide-react";
import { KpiCard } from "@/components/deliveries/kpi-card";
import { WateringPanel } from "@/components/activities/watering-panel";
import { DerivedStatusBadge } from "@/components/activities/derived-status-badge";
import { PlotLink } from "@/components/plots/plot-link";
import { NA, baht, num, pct } from "@/components/activities/act-format";
import type { ActivitiesData, ActivityEntry } from "@/lib/activities";
import { actualRaiOf, addDays, daysLate, derivedStatus, inRange, planRaiOf, ratio, uniqueArea } from "@/lib/activity-dashboard";
import { isWateringTask, type WateringStatus } from "@/lib/watering";
import { formatThaiShortDate } from "@/lib/format";

/**
 * Step 29: การให้น้ำ — แยก "พื้นที่ไม่ซ้ำ" (แปลงละไม่เกินพื้นที่แปลง) ออกจาก "พื้นที่สะสม" (นับทุกรอบ)
 * Step 29b: ปริมาณน้ำ / ชั่วโมงปั๊ม จากช่องรายละเอียดกิจกรรม (ไม่มีข้อมูล → N/A)
 * ค่าให้น้ำ = ค่าน้ำมันที่แบ่งให้เครื่องที่ชื่อมี ปั๊ม/สูบน้ำ (จากหน้าค่าใช้จ่าย)
 */
export function IrrigationTab({
  data,
  entries,
  from,
  to,
  subPlot,
  areaOf,
  status,
  canLog,
  onLog,
}: {
  data: ActivitiesData;
  entries: ActivityEntry[];
  from: string;
  to: string;
  subPlot: string;
  areaOf: Map<string, number>;
  status: Map<string, WateringStatus>;
  canLog: (plantId: string) => boolean;
  onLog: (plantId: string, subPlotId: string, remaining: number) => void;
}) {
  const water = useMemo(() => entries.filter((e) => isWateringTask(e.taskName)), [entries]);
  const rows = useMemo(
    () =>
      water
        .flatMap((e) => e.plots.map((p) => ({ e, p })))
        .filter(({ p }) => !subPlot || p.subPlotId === subPlot)
        .sort((a, b) => ((b.e.actualDate ?? b.e.planDate ?? "") < (a.e.actualDate ?? a.e.planDate ?? "") ? -1 : 1)),
    [water, subPlot],
  );
  const planned = rows.filter((r) => planRaiOf(r.p) > 0);
  const planRai = planned.reduce((s, r) => s + planRaiOf(r.p), 0);
  const actualOnPlan = planned.reduce((s, r) => s + actualRaiOf(r.p), 0);
  const cumulative = rows.reduce((s, r) => s + actualRaiOf(r.p), 0);
  const unique = uniqueArea(
    rows.map((r) => ({ subPlotId: r.p.subPlotId, rai: actualRaiOf(r.p) })),
    areaOf,
  );
  const scopeArea = data.groups.flatMap((g) => g.subPlots).filter((s) => !subPlot || s.id === subPlot).reduce((s, x) => s + x.areaRai, 0);
  const pumpCost = data.expensesReady
    ? data.expenses.filter((x) => inRange(x.date, from, to) && (!subPlot || x.subPlotId === subPlot)).reduce((s, x) => s + x.pumpFuel, 0)
    : null;
  // Step 29b: ปริมาณน้ำ/ชั่วโมงปั๊ม จากช่องรายละเอียด (นับต่อกิจกรรม ไม่ซ้ำตามจำนวนแปลง)
  const waterEntries = useMemo(
    () => water.filter((e) => (!subPlot || e.plots.some((p) => p.subPlotId === subPlot)) && e.details && (e.details.waterM3 || e.details.pumpHours)),
    [water, subPlot],
  );
  const waterM3 = waterEntries.reduce((s, e) => s + (e.details?.waterM3 ?? 0), 0);
  const pumpHours = waterEntries.reduce((s, e) => s + (e.details?.pumpHours ?? 0), 0);
  const raiWithWater = waterEntries.filter((e) => e.details?.waterM3).reduce((s, e) => s + e.plots.reduce((x, p) => x + actualRaiOf(p), 0), 0);
  const m3PerRai = ratio(waterM3, raiWithWater);
  const targetOf = new Map(data.targets.map((t) => [t.plantId, t]));
  const plantOfPlot = new Map(data.groups.flatMap((g) => g.subPlots.map((sp) => [sp.id, g.id] as const)));
  const stdM3 = (() => {
    const plantIds = new Set(waterEntries.flatMap((e) => e.plots.map((p) => plantOfPlot.get(p.subPlotId))));
    const vals = [...plantIds].map((id) => (id ? targetOf.get(id)?.waterM3PerRai : null)).filter((x): x is number => typeof x === "number");
    return vals.length === 1 ? vals[0] : null;
  })();
  const nextDue = (subPlotId: string, last: string | null): string | null => {
    const every = targetOf.get(plantOfPlot.get(subPlotId) ?? "")?.irrigationEveryDays;
    return last && every ? addDays(last, every) : null;
  };
  const roundsDone = [...status.values()].filter((s) => !subPlot || s.subPlotId === subPlot).reduce((s, x) => s + x.completedRounds, 0);

  // รอบที่ของแต่ละแถว (นับตามลำดับวันที่ของแปลง สะสมไร่ครบพื้นที่ = 1 รอบ)
  const roundOf = useMemo(() => {
    const m = new Map<string, number>();
    const byPlot = new Map<string, { key: string; date: string; rai: number }[]>();
    for (const r of rows) {
      const d = r.e.actualDate ?? r.e.planDate;
      if (!d) continue;
      const list = byPlot.get(r.p.subPlotId) ?? [];
      list.push({ key: r.p.id, date: d, rai: actualRaiOf(r.p) });
      byPlot.set(r.p.subPlotId, list);
    }
    for (const [id, list] of byPlot) {
      list.sort((a, b) => a.date.localeCompare(b.date));
      const area = areaOf.get(id) ?? 0;
      let round = 1;
      let acc = 0;
      for (const x of list) {
        m.set(x.key, round);
        acc += x.rai;
        if (area > 0 && acc >= area * 0.98) {
          round += 1;
          acc = 0;
        }
      }
    }
    return m;
  }, [rows, areaOf]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={Target} title="พื้นที่ตามแผนให้น้ำ" value={planRai > 0 ? num(planRai) : NA} unit={planRai > 0 ? "ไร่" : undefined} sub={planRai > 0 ? `คงเหลือ ${num(Math.max(planRai - actualOnPlan, 0))} ไร่` : "ยังไม่ได้ใส่ไร่ตามแผน"} tone="blue" />
        <KpiCard icon={Droplets} title="ให้น้ำแล้ว (ไม่ซ้ำ)" value={rows.length ? num(unique) : NA} unit={rows.length ? "ไร่" : undefined} sub={scopeArea > 0 ? `${pct((unique / scopeArea) * 100)} ของพื้นที่ ${num(scopeArea)} ไร่` : "ไม่มีข้อมูลพื้นที่"} tone="green" />
        <KpiCard icon={Layers} title="ให้น้ำสะสม (ทุกรอบ)" value={rows.length ? num(cumulative) : NA} unit={rows.length ? "ไร่" : undefined} sub={`ครบพื้นที่แล้วรวม ${roundsDone} รอบ`} tone="dark" />
        <KpiCard icon={Gauge} title="ผลงานเทียบแผน" value={pct(ratio(actualOnPlan * 100, planRai))} sub="ไร่ที่ให้น้ำ ÷ ไร่ตามแผน" tone="dark" />
        <KpiCard
          icon={Waves}
          title="ปริมาณน้ำที่ใช้"
          value={waterM3 > 0 ? num(waterM3) : NA}
          unit={waterM3 > 0 ? "ลบ.ม." : undefined}
          sub={m3PerRai !== null ? `${num(m3PerRai)} ลบ.ม./ไร่${stdM3 !== null ? ` · มาตรฐาน ${num(stdM3)}` : ""}` : data.form.detailsReady ? "ยังไม่มีการกรอกปริมาณน้ำ" : "ต้องรัน SQL step 29b ก่อน"}
          tone="blue"
          compact
        />
        <KpiCard
          icon={Timer}
          title="ชั่วโมงเครื่องสูบน้ำ"
          value={pumpHours > 0 ? num(pumpHours) : NA}
          unit={pumpHours > 0 ? "ชม." : undefined}
          sub={pumpHours > 0 && waterM3 > 0 ? `${num(waterM3 / pumpHours)} ลบ.ม./ชม.` : "กรอกได้ในฟอร์มบันทึกกิจกรรม"}
          tone="blue"
          compact
        />
        <KpiCard icon={Fuel} title="ค่าน้ำมันปั๊มน้ำ" value={baht(pumpCost)} sub="ค่าน้ำมันที่แบ่งให้ปั๊ม/เครื่องสูบน้ำ" tone="amber" compact />
        <KpiCard icon={Fuel} title="ค่าให้น้ำต่อไร่" value={pumpCost === null ? NA : baht(ratio(pumpCost, cumulative))} unit={pumpCost !== null && cumulative > 0 ? "/ไร่" : undefined} sub="ค่าน้ำมันปั๊ม ÷ ไร่ที่ให้น้ำสะสม" tone="amber" compact />
      </div>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
            <Droplets className="size-5 text-[#0284C7]" aria-hidden /> ตารางการให้น้ำ
          </h2>
          <span className="text-xs text-[#64748B]">{rows.length} รายการ (ตามตัวกรอง)</span>
        </header>
        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#64748B]">ยังไม่มีการให้น้ำในช่วงนี้ (นับงานที่ชื่อมีคำว่า ให้น้ำ / รดน้ำ / สูบน้ำ)</p>
        ) : (
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="sticky top-0 bg-[#F8FAF9] text-left text-xs text-[#64748B] shadow-[0_1px_0_#E2E8F0]">
                <tr>
                  <th className="px-3 py-2 font-medium">แปลงย่อย</th>
                  <th className="px-3 py-2 text-center font-medium">รอบที่</th>
                  <th className="px-3 py-2 font-medium">วันแผน</th>
                  <th className="px-3 py-2 font-medium">วันทำจริง</th>
                  <th className="px-3 py-2 text-right font-medium">แผน (ไร่)</th>
                  <th className="px-3 py-2 text-right font-medium">ให้น้ำแล้ว (ไร่)</th>
                  <th className="px-3 py-2 text-right font-medium">พื้นที่แปลง</th>
                  <th className="px-3 py-2 text-right font-medium">น้ำ (ลบ.ม.)</th>
                  <th className="px-3 py-2 font-medium">ล่าสุด / รอบถัดไป</th>
                  <th className="px-3 py-2 font-medium">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 200).map(({ e, p }) => {
                  const s = status.get(p.subPlotId);
                  return (
                    <tr key={p.id} className="border-t border-[#E2E8F0] hover:bg-[#F4F7F6]">
                      <td className="px-3 py-2">
                        <PlotLink id={p.subPlotId} name={p.subPlotName} />
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums">{roundOf.get(p.id) ?? "–"}</td>
                      <td className="px-3 py-2 tabular-nums">{e.planDate ? formatThaiShortDate(e.planDate) : "–"}</td>
                      <td className="px-3 py-2 tabular-nums">{e.actualDate ? formatThaiShortDate(e.actualDate) : "–"}</td>
                      <td className="px-3 py-2 text-right text-[#0EA5E9] tabular-nums">{planRaiOf(p) > 0 ? num(planRaiOf(p)) : "–"}</td>
                      <td className="px-3 py-2 text-right font-medium text-[#0284C7] tabular-nums">{num(actualRaiOf(p))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.areaRai > 0 ? num(p.areaRai) : NA}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{e.details?.waterM3 ? num(e.details.waterM3) : "–"}</td>
                      <td className="px-3 py-2 text-xs text-[#64748B] tabular-nums">
                        {s?.lastDate ? formatThaiShortDate(s.lastDate) : "–"}
                        {(() => {
                          const n = nextDue(p.subPlotId, s?.lastDate ?? null);
                          return n ? <span className={n < data.today ? "block font-semibold text-[#DC2626]" : "block text-[#0284C7]"}>ถัดไป {formatThaiShortDate(n)}</span> : null;
                        })()}
                      </td>
                      <td className="px-3 py-2">
                        <DerivedStatusBadge status={derivedStatus(e, data.today)} late={daysLate(e, data.today)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-[#E2E8F0] px-4 py-2 text-[11px] text-[#94A3B8]">
          ตัวอย่างการคำนวณ: แปลงพื้นที่ 48.56 ไร่ ให้น้ำแล้ว 3 ไร่ = 6.2% · รอบให้น้ำถัดไป = วันที่ให้น้ำล่าสุด + จำนวนวันที่ผู้บริหารตั้งไว้ในปุ่ม “ตั้งเป้าหมาย” (ไม่กำหนดตายตัวในโปรแกรม)
        </p>
      </section>

      <WateringPanel groups={data.groups} status={status} canLog={canLog} onLog={onLog} />
    </div>
  );
}
