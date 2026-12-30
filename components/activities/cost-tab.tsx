"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, Coins, Fuel, Gauge, HardHat, Layers, Tractor, Wallet } from "lucide-react";
import { KpiCard } from "@/components/deliveries/kpi-card";
import { NA, baht, num, num2, pct } from "@/components/activities/act-format";
import type { ActivitiesData, ActivityEntry } from "@/lib/activities";
import { actualRaiOf, contractorStats, expenseShares, inRange, linkedCostByEntry, productivityByTask, ratio } from "@/lib/activity-dashboard";
import { STAGES } from "@/lib/constants";
import { CostKindTable } from "@/components/activities/cost-kind-table";

function Bars({ rows, total, color = "#007F5F" }: { rows: { key: string; label: React.ReactNode; amount: number; extra?: React.ReactNode }[]; total: number; color?: string }) {
  const max = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex justify-between gap-2 text-xs">
            <span className="truncate font-medium text-[#0F172A]">{r.label}</span>
            <span className="shrink-0 text-[#64748B] tabular-nums">
              {baht(r.amount)} · {pct(ratio(r.amount * 100, total))}
              {r.extra}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{ width: `${(r.amount / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, icon: Icon, children, note }: { title: string; icon: typeof Wallet; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
        <Icon className="size-5 text-[#007F5F]" aria-hidden /> {title}
      </h2>
      {children}
      {note && <p className="mt-3 text-[11px] text-[#94A3B8]">{note}</p>}
    </section>
  );
}

/**
 * Step 29: ประสิทธิภาพและต้นทุน — อ่านจากหน้าค่าใช้จ่ายเดิม (ไม่บันทึกซ้ำ)
 * ค่าหญ้าอัตโนมัติ (ต่อใบส่งมอบ) แยกออก ไม่นับเป็นค่ากิจกรรม
 * ค่าใช้จ่ายแบ่งหลายแปลงใช้สัดส่วนที่ผู้บันทึกเลือกไว้ (plot_split) · ส่วนกลาง Plant = ยังไม่ได้จัดสรรลงแปลง
 */
export function CostTab({ data, entries, from, to, subPlot }: { data: ActivitiesData; entries: ActivityEntry[]; from: string; to: string; subPlot: string }) {
  const plotName = useMemo(() => new Map(data.groups.flatMap((g) => g.subPlots.map((s) => [s.id, s.name] as const))), [data.groups]);
  const exp = useMemo(() => data.expenses.filter((x) => inRange(x.date, from, to)), [data.expenses, from, to]);
  const shares = useMemo(
    () =>
      exp
        .flatMap((x) => expenseShares(x).map((s) => ({ ...s, x })))
        .filter((s) => !subPlot || s.subPlotId === subPlot),
    [exp, subPlot],
  );
  const activity = shares.filter((s) => !s.x.deliveryId);
  const grass = shares.filter((s) => s.x.deliveryId).reduce((t, s) => t + s.amount, 0);
  const total = activity.reduce((t, s) => t + s.amount, 0);
  const unallocatedPlot = activity.filter((s) => !s.subPlotId).reduce((t, s) => t + s.amount, 0);
  const noStage = activity.filter((s) => !s.x.stageName).reduce((t, s) => t + s.amount, 0);
  const tons = data.cutLog.filter((r) => inRange(r.date, from, to) && (!subPlot || r.subPlotId === subPlot)).reduce((t, r) => t + r.tons, 0);

  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of activity) m.set(s.x.category, (m.get(s.x.category) ?? 0) + s.amount);
    return [...m.entries()].map(([key, amount]) => ({ key, label: key, amount })).sort((a, b) => b.amount - a.amount);
  }, [activity]);

  const byStage = STAGES.map((name, i) => {
    const amount = activity.filter((s) => s.x.stageName === name).reduce((t, s) => t + s.amount, 0);
    const rai = entries.filter((e) => e.stageIndex === i).flatMap((e) => e.plots).reduce((t, p) => t + actualRaiOf(p), 0);
    return { key: name, label: `${i + 1}. ${name}`, amount, rai, perRai: ratio(amount, rai) };
  }).filter((r) => r.amount > 0);

  const byPlot = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of activity) if (s.subPlotId) m.set(s.subPlotId, (m.get(s.subPlotId) ?? 0) + s.amount);
    return [...m.entries()].map(([key, amount]) => ({ key, label: plotName.get(key) ?? "แปลงอื่น", amount })).sort((a, b) => b.amount - a.amount);
  }, [activity, plotName]);

  const machines = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of exp) {
      if (subPlot && x.subPlotId !== subPlot) continue;
      for (const f of x.fuelByMachine) m.set(f.machine, (m.get(f.machine) ?? 0) + f.amount);
    }
    return [...m.entries()].map(([key, amount]) => ({ key, label: key, amount })).sort((a, b) => b.amount - a.amount);
  }, [exp, subPlot]);
  const fuelTotal = machines.reduce((t, r) => t + r.amount, 0);
  const labor = byCat.filter((c) => c.key.includes("แรง")).reduce((t, c) => t + c.amount, 0);
  const prod = useMemo(() => productivityByTask(entries.filter((e) => !e.deliveryId)), [entries]);
  const linked = useMemo(() => (data.linksReady ? linkedCostByEntry(data) : null), [data]);
  const contractors = useMemo(() => contractorStats(entries, linked), [entries, linked]);
  const linkedByTask = useMemo(() => {
    const m = new Map<string, number>();
    if (!linked) return m;
    for (const e of entries) {
      const c = linked.get(e.key);
      if (!c) continue;
      const k = e.taskName.trim() || "(ไม่ระบุชื่องาน)";
      m.set(k, (m.get(k) ?? 0) + c);
    }
    return m;
  }, [entries, linked]);

  if (!data.expensesReady)
    return <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">อ่านข้อมูลค่าใช้จ่ายไม่ได้ (ไม่มีสิทธิ์หรือระบบผิดพลาด) จึงแสดงต้นทุนไม่ได้</p>;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={Wallet} title="ค่าใช้จ่ายกิจกรรมรวม" value={baht(total)} sub={`ไม่รวมค่าหญ้าอัตโนมัติ ${baht(grass)}`} tone="amber" />
        <KpiCard icon={HardHat} title="ค่าแรงงาน" value={baht(labor)} sub="หมวดที่ชื่อมีคำว่า แรง" tone="dark" />
        <KpiCard icon={Fuel} title="ค่าน้ำมันที่แบ่งให้เครื่องจักร" value={baht(fuelTotal)} sub={`${machines.length} เครื่อง`} tone="dark" />
        <KpiCard icon={Coins} title="ต้นทุนต่อตันที่ส่ง" value={baht(ratio(total, tons))} unit={tons > 0 ? "/ตัน" : undefined} sub={tons > 0 ? `${baht(total)} ÷ ${num2(tons)} ตัน` : "ยังไม่มีการส่งมอบในช่วงนี้"} tone="green" />
      </div>

      {(unallocatedPlot > 0 || noStage > 0) && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            ข้อมูลต้นทุนยังจัดสรรไม่ครบ: ค่าใช้จ่ายส่วนกลาง Plant (ไม่ระบุแปลง) {baht(unallocatedPlot)} · ไม่ระบุขั้นตอน {baht(noStage)} — ต้นทุนต่อไร่รายขั้นจึงคิดจากเฉพาะรายการที่ระบุขั้นตอนเท่านั้น ยังไม่มีวิธีกระจายส่วนกลางที่อนุมัติ
          </span>
        </p>
      )}

      <CostKindTable
        shares={activity.map((s) => ({ subPlotId: s.subPlotId, stageName: s.x.stageName, amount: s.amount }))}
        plots={data.groups.flatMap((g) => g.subPlots.map((s) => ({ id: s.id, name: s.name, areaRai: s.areaRai, plant: g.name })))}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="ต้นทุนตามหมวดค่าใช้จ่าย" icon={Wallet}>
          {byCat.length ? <Bars rows={byCat} total={total} /> : <p className="text-sm text-[#64748B]">ยังไม่มีค่าใช้จ่ายในช่วงนี้</p>}
        </Panel>
        <Panel title="ต้นทุนตามขั้นตอนงาน และต่อไร่" icon={Layers} note="ต่อไร่ = ค่าใช้จ่ายที่ระบุขั้นตอนนั้น ÷ ไร่ที่ทำจริงของขั้นนั้นในช่วงเดียวกัน (N/A เมื่อไม่มีไร่)">
          {byStage.length ? (
            <Bars
              rows={byStage.map((r) => ({ ...r, extra: <> · {r.perRai === null ? "ต่อไร่ N/A" : `${baht(r.perRai)}/ไร่`}</> }))}
              total={total}
              color="#0EA5E9"
            />
          ) : (
            <p className="text-sm text-[#64748B]">ยังไม่มีค่าใช้จ่ายที่ระบุขั้นตอน</p>
          )}
        </Panel>
        <Panel title="ต้นทุนรายแปลงย่อย (10 อันดับ)" icon={Gauge} note="รายการที่แบ่งหลายแปลงคิดตามสัดส่วนที่บันทึกไว้ในหน้าค่าใช้จ่าย">
          {byPlot.length ? (
            <Bars rows={byPlot.slice(0, 10).map((r) => ({ ...r, label: <Link href={`/plots/${r.key}`} className="hover:underline">{r.label}</Link> }))} total={total} color="#10B981" />
          ) : (
            <p className="text-sm text-[#64748B]">ยังไม่มีค่าใช้จ่ายที่ระบุแปลง</p>
          )}
        </Panel>
        <Panel title="ค่าน้ำมันรายเครื่องจักร" icon={Tractor} note="ชั่วโมงเครื่องกรอกได้ในฟอร์มกิจกรรม (ดูไร่/ชม.เครื่อง ในตารางด้านล่าง)">
          {machines.length ? <Bars rows={machines} total={fuelTotal} color="#F59E0B" /> : <p className="text-sm text-[#64748B]">ยังไม่มีการแบ่งค่าน้ำมันให้เครื่องจักร</p>}
        </Panel>
      </div>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
            <Gauge className="size-5 text-[#007F5F]" aria-hidden /> ผลิตภาพตามประเภทงาน
          </h2>
          <span className="text-xs text-[#64748B]">ไร่ต่อวันทำงาน = ไร่ทำจริง ÷ จำนวนวันที่มีงานจริง</span>
        </header>
        {prod.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#64748B]">ยังไม่มีกิจกรรมในช่วงนี้</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-sm">
              <thead className="bg-[#F8FAF9] text-left text-xs text-[#64748B]">
                <tr>
                  <th className="px-3 py-2 font-medium">ประเภทงาน</th>
                  <th className="px-3 py-2 font-medium">ขั้นตอน</th>
                  <th className="px-3 py-2 text-right font-medium">จำนวนงาน</th>
                  <th className="px-3 py-2 text-right font-medium">แผน (ไร่)</th>
                  <th className="px-3 py-2 text-right font-medium">ทำจริง (ไร่)</th>
                  <th className="px-3 py-2 text-right font-medium">สำเร็จ</th>
                  <th className="px-3 py-2 text-right font-medium">วันทำงาน</th>
                  <th className="px-3 py-2 text-right font-medium">ไร่/วัน</th>
                  <th className="px-3 py-2 text-right font-medium">ไร่/คน-วัน</th>
                  <th className="px-3 py-2 text-right font-medium">ไร่/ชม.เครื่อง</th>
                  <th className="px-3 py-2 text-right font-medium">บิลที่ผูก / ต่อไร่</th>
                </tr>
              </thead>
              <tbody>
                {prod.slice(0, 50).map((r) => (
                  <tr key={r.task} className="border-t border-[#E2E8F0] hover:bg-[#F4F7F6]">
                    <td className="px-3 py-2 font-medium text-[#0F172A]">{r.task}</td>
                    <td className="px-3 py-2 text-xs text-[#64748B]">{r.stageName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.count}</td>
                    <td className="px-3 py-2 text-right text-[#0EA5E9] tabular-nums">{r.planRai > 0 ? num(r.planRai) : "–"}</td>
                    <td className="px-3 py-2 text-right text-[#007F5F] tabular-nums">{num(r.actualRai)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(r.achievement)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.workDays || "–"}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{num(r.raiPerDay)}</td>
                    <td className={r.raiPerManDay === null ? "px-3 py-2 text-right text-[#94A3B8]" : "px-3 py-2 text-right tabular-nums"}>{r.raiPerManDay === null ? NA : num(r.raiPerManDay)}</td>
                    <td className={r.raiPerMachineHour === null ? "px-3 py-2 text-right text-[#94A3B8]" : "px-3 py-2 text-right tabular-nums"}>{r.raiPerMachineHour === null ? NA : num(r.raiPerMachineHour)}</td>
                    <td className="px-3 py-2 text-right text-xs tabular-nums">
                      {linkedByTask.get(r.task) ? (
                        <>
                          <span className="block font-medium">{baht(linkedByTask.get(r.task) ?? 0)}</span>
                          <span className="block text-[#64748B]">{baht(ratio(linkedByTask.get(r.task) ?? 0, r.actualRai))}/ไร่</span>
                        </>
                      ) : (
                        <span className="text-[#94A3B8]">{NA}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-[#E2E8F0] px-4 py-2 text-[11px] text-[#94A3B8]">
          ไร่/คน-วัน = ไร่ทำจริง ÷ (จำนวนคน × 1 วันต่อกิจกรรม) เฉพาะกิจกรรมที่กรอกจำนวนคน · ไร่/ชม.เครื่อง เฉพาะที่กรอกชั่วโมงเครื่อง · บิลที่ผูก = ค่าใช้จ่ายที่เลือกผูกในฟอร์มกิจกรรม
          {!data.form.detailsReady && " · ต้องรัน SQL step 29b ก่อนจึงจะกรอกได้"}
        </p>
      </section>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
            <HardHat className="size-5 text-[#007F5F]" aria-hidden /> ผลงานตามผู้รับเหมา / ทีมงาน
          </h2>
          <span className="text-xs text-[#64748B]">จากช่อง “ผู้รับเหมา/ทีม” ในฟอร์มกิจกรรม</span>
        </header>
        {contractors.length === 0 ? (
          <p className="p-6 text-center text-sm text-[#64748B]">ยังไม่มีกิจกรรมที่ระบุผู้รับเหมา/ทีมในช่วงนี้</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-[#F8FAF9] text-left text-xs text-[#64748B]">
                <tr>
                  <th className="px-3 py-2 font-medium">ผู้รับเหมา / ทีม</th>
                  <th className="px-3 py-2 text-right font-medium">จำนวนงาน</th>
                  <th className="px-3 py-2 text-right font-medium">ทำจริง (ไร่)</th>
                  <th className="px-3 py-2 text-right font-medium">ไร่/คน-วัน</th>
                  <th className="px-3 py-2 text-right font-medium">บิลที่ผูก</th>
                  <th className="px-3 py-2 text-right font-medium">บาท/ไร่</th>
                </tr>
              </thead>
              <tbody>
                {contractors.map((c) => (
                  <tr key={c.name} className="border-t border-[#E2E8F0] hover:bg-[#F4F7F6]">
                    <td className="px-3 py-2 font-medium text-[#0F172A]">{c.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.count}</td>
                    <td className="px-3 py-2 text-right text-[#007F5F] tabular-nums">{num(c.actualRai)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.raiPerManDay === null ? NA : num(c.raiPerManDay)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.cost ? baht(c.cost) : NA}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{c.costPerRai === null ? NA : baht(c.costPerRai)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
