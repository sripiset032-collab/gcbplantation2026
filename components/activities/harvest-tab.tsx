"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, FileText, Gauge, Layers, Scissors, Target, Truck, Wheat } from "lucide-react";
import { KpiCard } from "@/components/deliveries/kpi-card";
import { CutProgress } from "@/components/activities/cut-progress";
import { PlotLink } from "@/components/plots/plot-link";
import { NA, baht, num, num2 } from "@/components/activities/act-format";
import type { ActivitiesData, ActivityEntry } from "@/lib/activities";
import { inRange, ratio, resourceStats, uniqueArea, yieldPerYear } from "@/lib/activity-dashboard";
import { formatThaiShortDate } from "@/lib/format";

/**
 * Step 29: การเก็บเกี่ยว
 * - ผลผลิตเก็บเกี่ยว = ตันในกิจกรรมขั้นเก็บเกี่ยว (รวมที่สร้างอัตโนมัติจากใบส่งมอบ)
 * - ปริมาณส่งมอบ = น้ำหนักสุทธิในใบส่งมอบ (แยก KPI ไม่ใช้แทนกัน)
 * - Yield ต่อรอบตัด = ตัน ÷ ไร่ที่ตัด เฉพาะแถวที่ใส่ไร่ · แถวที่ไม่มีไร่ → เตือนคุณภาพข้อมูล
 * - ไม่นับพื้นที่ซ้ำตามจำนวนใบ/เที่ยวรถ: พื้นที่ไม่ซ้ำ = ไร่สะสมของแปลงไม่เกินพื้นที่แปลง
 */
export function HarvestTab({ data, entries, from, to, subPlot, areaOf }: { data: ActivitiesData; entries: ActivityEntry[]; from: string; to: string; subPlot: string; areaOf: Map<string, number> }) {
  const harvest = entries.filter((e) => e.stageIndex === 3);
  const withTons = harvest.filter((e) => e.totalTons !== null);
  const harvestTons = withTons.length ? withTons.reduce((s, e) => s + (e.totalTons ?? 0), 0) : null;
  const cut = useMemo(() => data.cutLog.filter((r) => inRange(r.date, from, to) && (!subPlot || r.subPlotId === subPlot)), [data.cutLog, from, to, subPlot]);
  const delivered = cut.length ? cut.reduce((s, r) => s + r.tons, 0) : null;
  const withRai = cut.filter((r) => (r.rai ?? 0) > 0);
  const noRai = cut.filter((r) => !((r.rai ?? 0) > 0));
  const raiCum = withRai.reduce((s, r) => s + (r.rai ?? 0), 0);
  const raiUnique = uniqueArea(
    withRai.map((r) => ({ subPlotId: r.subPlotId, rai: r.rai ?? 0 })),
    areaOf,
  );
  const yieldRound = ratio(
    withRai.reduce((s, r) => s + r.tons, 0),
    raiCum,
  );
  const dnCount = new Set(cut.map((r) => r.deliveryId)).size;
  const days = Object.values(data.cutCosts).filter((d) => inRange(d.date, from, to));
  const cutFuel = days.reduce((s, d) => s + d.fuel, 0);
  const cutTons = days.filter((d) => d.fuel > 0).reduce((s, d) => s + d.tons, 0);

  // Step 29b: เป้าหมายตัน/ไร่ (ตั้งต่อ Plant) · Yield ต่อปี · ตัน/ชั่วโมงเครื่อง
  const plantOfPlot = useMemo(() => new Map(data.groups.flatMap((g) => g.subPlots.map((sp) => [sp.id, g.id] as const))), [data.groups]);
  const scopePlants = new Set((subPlot ? [plantOfPlot.get(subPlot)] : data.groups.map((g) => g.id)).filter(Boolean));
  const targetVals = [...new Set(data.targets.filter((t) => scopePlants.has(t.plantId) && t.targetYieldTonRai !== null).map((t) => t.targetYieldTonRai as number))];
  const targetYield = targetVals.length === 1 ? targetVals[0] : null;
  const achieve = targetYield !== null && yieldRound !== null ? ratio(yieldRound * 100, targetYield) : null;
  const perYear = yieldPerYear(data, areaOf, subPlot);
  const res = resourceStats(harvest);

  // ตาราง: 1 ใบส่งมอบ = 1 แถว (แปลงหลายแปลงแสดงในแถวเดียว)
  const byDn = useMemo(() => {
    const m = new Map<string, { id: string; dn: string; date: string; customer: string; plots: typeof cut; tons: number; rai: number | null }>();
    for (const r of cut) {
      const x = m.get(r.deliveryId) ?? { id: r.deliveryId, dn: r.dnNumber, date: r.date, customer: r.customer, plots: [], tons: 0, rai: null };
      x.plots.push(r);
      x.tons += r.tons;
      if ((r.rai ?? 0) > 0) x.rai = (x.rai ?? 0) + (r.rai ?? 0);
      m.set(r.deliveryId, x);
    }
    return [...m.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [cut]);
  const actByDn = useMemo(() => new Set(data.entries.filter((e) => e.deliveryId).map((e) => e.deliveryId as string)), [data.entries]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={Wheat} title="ผลผลิตเก็บเกี่ยว" value={harvestTons === null ? NA : num2(harvestTons)} unit={harvestTons === null ? undefined : "ตัน"} sub={`${harvest.length} กิจกรรมเก็บเกี่ยว`} tone="green" />
        <KpiCard icon={Truck} title="ปริมาณส่งมอบ" value={delivered === null ? NA : num2(delivered)} unit={delivered === null ? undefined : "ตัน"} sub={`${dnCount} ใบส่งมอบ (เที่ยว)`} tone="dark" />
        <KpiCard icon={Layers} title="พื้นที่ตัด (ไม่ซ้ำ)" value={raiCum > 0 ? num(raiUnique) : NA} unit={raiCum > 0 ? "ไร่" : undefined} sub={`ตัดสะสม ${num(raiCum)} ไร่`} tone="dark" />
        <KpiCard icon={Gauge} title="Yield ต่อรอบตัด" value={yieldRound === null ? NA : num2(yieldRound)} unit={yieldRound === null ? undefined : "ตัน/ไร่"} sub={noRai.length ? `ไม่รวม ${noRai.length} แถวที่ไม่มีไร่` : "ตัน ÷ ไร่ที่ตัด"} tone={noRai.length ? "amber" : "green"} />
        <KpiCard
          icon={Target}
          title="Yield เป้าหมาย"
          value={targetYield === null ? NA : num2(targetYield)}
          unit={targetYield === null ? undefined : "ตัน/ไร่"}
          sub={targetYield === null ? (targetVals.length > 1 ? "แต่ละ Plant ตั้งไม่เท่ากัน · เลือกแปลงเพื่อดู" : "ผู้บริหารตั้งได้ที่ปุ่ม “ตั้งเป้าหมาย”") : achieve === null ? "ยังไม่มี Yield จริงเทียบ" : `ทำได้ ${num(achieve)}% ของเป้า`}
          tone={achieve !== null && achieve < 100 ? "amber" : "blue"}
          compact
        />
        <KpiCard icon={Scissors} title="ค่าตัดต่อตัน" value={baht(ratio(cutFuel, cutTons))} unit={cutTons > 0 && cutFuel > 0 ? "/ตัน" : undefined} sub="น้ำมันรถตัด ÷ ตันของวันนั้น (ทุก Plant)" tone="amber" compact />
        <KpiCard
          icon={Gauge}
          title="ผลิตภาพการเก็บเกี่ยว"
          value={res.tonPerHour === null ? NA : num2(res.tonPerHour)}
          unit={res.tonPerHour === null ? undefined : "ตัน/ชม."}
          sub={res.tonPerHour === null ? "ใส่ชั่วโมงเครื่องในกิจกรรมเก็บเกี่ยวที่บันทึกเอง" : `จาก ${num(res.machineHours)} ชม.เครื่อง`}
          tone="blue"
          compact
        />
        <KpiCard
          icon={Target}
          title="Yield ต่อปี (12 เดือนล่าสุด)"
          value={perYear.value === null ? NA : num2(perYear.value)}
          unit={perYear.value === null ? undefined : "ตัน/ไร่/ปี"}
          sub={perYear.value === null ? "ยังไม่มีการตัดที่ใส่ไร่ใน 12 เดือน" : `ตัดเฉลี่ย ${num(perYear.rounds)} รอบ/ปี`}
          tone="blue"
          compact
        />
      </div>

      {noRai.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          มี {noRai.length} แถว ({num2(noRai.reduce((s, r) => s + r.tons, 0))} ตัน) ที่มีน้ำหนักแต่ไม่ได้ใส่ “ไร่ที่ตัด” ในใบส่งมอบ จึงไม่นำไปคิด Yield (ระบบไม่ประมาณพื้นที่ให้เอง) · แก้ได้ที่หน้าส่งมอบ
        </p>
      )}

      <section className="rounded-2xl border border-[#E2E8F0] bg-white">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
            <FileText className="size-5 text-[#007F5F]" aria-hidden /> ตารางเก็บเกี่ยว & ส่งมอบ
          </h2>
          <span className="text-xs text-[#64748B]">1 แถว = 1 ใบส่งมอบ · เก็บเกี่ยวสร้างอัตโนมัติจากใบส่งมอบ{cut.some((r) => r.tonsEstimated) && " · ≈ ตันรายแปลงที่ระบบประมาณ"}</span>
        </header>
        {byDn.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#64748B]">ยังไม่มีการส่งมอบในช่วงนี้</p>
        ) : (
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="sticky top-0 bg-[#F8FAF9] text-left text-xs text-[#64748B] shadow-[0_1px_0_#E2E8F0]">
                <tr>
                  <th className="px-3 py-2 font-medium">วันที่</th>
                  <th className="px-3 py-2 font-medium">ใบส่งมอบ</th>
                  <th className="px-3 py-2 font-medium">แปลงที่ตัด</th>
                  <th className="px-3 py-2 font-medium">ลูกค้า</th>
                  <th className="px-3 py-2 text-right font-medium">ตัน</th>
                  <th className="px-3 py-2 text-right font-medium">ไร่ที่ตัด</th>
                  <th className="px-3 py-2 text-right font-medium">ตัน/ไร่</th>
                  <th className="px-3 py-2 font-medium">กิจกรรมเก็บเกี่ยว</th>
                </tr>
              </thead>
              <tbody>
                {byDn.slice(0, 200).map((d) => (
                  <tr key={d.id} className="border-t border-[#E2E8F0] hover:bg-[#F4F7F6]">
                    <td className="px-3 py-2 tabular-nums">{formatThaiShortDate(d.date)}</td>
                    <td className="px-3 py-2">
                      <Link href={`/deliveries?focus=${d.id}`} className="font-medium text-sky-700 hover:underline">
                        {d.dn || "เปิดใบส่งมอบ"}
                      </Link>
                    </td>
                    <td className="max-w-[240px] px-3 py-2 text-xs">
                      {d.plots.map((p, i) => (
                        <span key={`${p.subPlotId}-${i}`}>
                          {i > 0 && ", "}
                          <PlotLink id={p.subPlotId} name={p.subPlotName} />
                          {d.plots.length > 1 && <span className="text-[#94A3B8]"> {p.tonsEstimated && "≈ "}{num2(p.tons)}</span>}
                        </span>
                      ))}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-xs text-[#334155]">{d.customer || "–"}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{num2(d.tons)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.rai === null ? <span className="text-amber-700">ไม่มีข้อมูล</span> : num(d.rai)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.rai ? num2(d.tons / d.rai) : NA}</td>
                    <td className="px-3 py-2 text-xs">
                      {actByDn.has(d.id) ? (
                        <span className="rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">อัตโนมัติจากการส่งมอบ</span>
                      ) : (
                        <span className="text-[#94A3B8]">ไม่พบ (ตรวจสอบ)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CutProgress rows={data.cutLog.filter((r) => !subPlot || r.subPlotId === subPlot)} today={data.today} />
    </div>
  );
}
