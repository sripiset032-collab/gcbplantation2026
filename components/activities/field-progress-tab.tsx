"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Building2, Grid3x3, LayoutGrid, Map as MapIcon, Search, UserRound, Wallet } from "lucide-react";
import { SubPlotCard } from "@/components/activities/sub-plot-card";
import { PlotLink } from "@/components/plots/plot-link";
import { num, pct } from "@/components/activities/act-format";
import type { ActivitiesData, ActivityEntry } from "@/lib/activities";
import { derivedStatus, entryDate, type ActFilters } from "@/lib/activity-dashboard";
import { AREA_STAGES } from "@/lib/constants";
import { daysBetween, formatBaht, formatThaiShortDate } from "@/lib/format";
import type { WateringStatus } from "@/lib/watering";
import { inputClass } from "@/components/ui/form";

function cellTone(v: number, plan: number, count: number) {
  if (count === 0) return "bg-slate-50 text-[#94A3B8]";
  if (v >= 100) return "bg-[#10B981] text-white";
  if (plan > 0 && v < plan) return "bg-amber-100 text-amber-900";
  if (v > 0) return "bg-[#E8F5EE] text-[#064E3B]";
  return "bg-sky-50 text-sky-800";
}

/** Step 29: ความคืบหน้ารายแปลง — การ์ดเดิม หรือ ตาราง Matrix (แถว = แปลงย่อย, คอลัมน์ = ขั้นตอน) */
export function FieldProgressTab({
  data,
  entries,
  subPlotFilter,
  watering,
  canLog,
  onLog,
  onDrill,
}: {
  data: ActivitiesData;
  entries: ActivityEntry[];
  subPlotFilter: string;
  watering: Map<string, WateringStatus>;
  canLog: (plantId: string) => boolean;
  onLog: (plantId: string, subPlotId: string) => void;
  onDrill: (patch: Partial<ActFilters>) => void;
}) {
  const [view, setView] = useState<"matrix" | "cards">("matrix");
  const [q, setQ] = useState("");
  const today = data.today;

  const perPlot = useMemo(() => {
    const m = new Map<string, { last: ActivityEntry | null; next: ActivityEntry | null; overdue: number; creators: Map<string, number> }>();
    for (const e of entries) {
      for (const p of e.plots) {
        const r = m.get(p.subPlotId) ?? { last: null, next: null, overdue: 0, creators: new Map() };
        if (e.actualDate && (!r.last || (r.last.actualDate ?? "") < e.actualDate)) r.last = e;
        if (e.planDate && e.planDate >= today && e.status !== "เสร็จสิ้น" && (!r.next || (r.next.planDate ?? "") > e.planDate)) r.next = e;
        if (derivedStatus(e, today) === "overdue") r.overdue += 1;
        if (e.creatorName) r.creators.set(e.creatorName, (r.creators.get(e.creatorName) ?? 0) + 1);
        m.set(p.subPlotId, r);
      }
    }
    return m;
  }, [entries, today]);
  const nextCal = useMemo(() => {
    const m = new Map<string, (typeof data.calendarTasks)[number]>();
    for (const t of data.calendarTasks) {
      const cur = m.get(t.subPlotId);
      if (!cur || t.dueDate < cur.dueDate) m.set(t.subPlotId, t);
    }
    return m;
  }, [data]);

  const needle = q.trim().toLowerCase();
  const groups = data.groups
    .map((g) => ({ ...g, subPlots: g.subPlots.filter((s) => (!subPlotFilter || s.id === subPlotFilter) && (!needle || s.name.toLowerCase().includes(needle))) }))
    .filter((g) => g.subPlots.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="มุมมอง" className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 text-sm">
          {(
            [
              ["matrix", "ตาราง Matrix", Grid3x3],
              ["cards", "การ์ดรายแปลง", LayoutGrid],
            ] as const
          ).map(([k, l, Icon]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={clsx("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium", view === k ? "bg-[#007F5F] text-white" : "text-[#64748B] hover:bg-slate-50")}>
              <Icon className="size-4" aria-hidden /> {l}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">ค้นหาแปลง</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาแปลง" className={`${inputClass} w-48 pl-9`} />
          </label>
          <Link href="/map" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#334155] hover:bg-slate-50">
            <MapIcon className="size-4" aria-hidden /> ดูบนแผนที่
          </Link>
        </div>
      </div>

      {groups.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ไม่พบแปลงที่ตรงกับตัวกรอง</p>}

      {groups.map((group) => (
        <section key={group.id} className="space-y-3" aria-labelledby={`fp-${group.id}`}>
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-[#E8F5EE] px-4 py-3">
            <h2 id={`fp-${group.id}`} className="flex items-center gap-2 font-semibold text-[#064E3B]">
              <Building2 className="size-4" aria-hidden /> {group.name} <span className="text-sm font-normal">({group.subPlots.length} แปลง)</span>
            </h2>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#064E3B]/80">
              <span className="inline-flex items-center gap-1">
                <UserRound className="size-4" aria-hidden /> ผู้จัดการ {group.managerName ?? "–"}
              </span>
              <span className="inline-flex items-center gap-1">
                <Wallet className="size-4" aria-hidden /> ค่าใช้จ่ายส่วนกลาง {formatBaht(group.overheadCost)}
              </span>
            </p>
          </header>

          {view === "cards" ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {group.subPlots.map((sp) => (
                <SubPlotCard key={sp.id} subPlot={sp} onLog={canLog(group.id) ? () => onLog(group.id, sp.id) : undefined} />
              ))}
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-auto rounded-2xl border border-[#E2E8F0] bg-white">
              <table className="w-full min-w-[1100px] text-sm">
                <thead className="sticky top-0 z-10 bg-[#F8FAF9] text-left text-xs text-[#64748B] shadow-[0_1px_0_#E2E8F0]">
                  <tr>
                    <th className="sticky left-0 bg-[#F8FAF9] px-3 py-2.5 font-medium">แปลงย่อย</th>
                    <th className="px-2 py-2.5 text-right font-medium">พื้นที่</th>
                    <th className="px-2 py-2.5 font-medium">อายุพืช</th>
                    {AREA_STAGES.map((s, i) => (
                      <th key={s} className="px-1 py-2.5 text-center font-medium">
                        {i + 1}. {s}
                      </th>
                    ))}
                    <th className="px-1 py-2.5 text-center font-medium">ให้น้ำ (รอบนี้)</th>
                    <th className="px-2 py-2.5 font-medium">งานล่าสุด</th>
                    <th className="px-2 py-2.5 font-medium">งานถัดไป</th>
                    <th className="px-2 py-2.5 font-medium">ผู้บันทึกหลัก</th>
                    <th className="px-2 py-2.5 font-medium">ความเสี่ยง</th>
                  </tr>
                </thead>
                <tbody>
                  {group.subPlots.map((sp) => {
                    const info = perPlot.get(sp.id);
                    const w = watering.get(sp.id);
                    const lastCut = data.lastCutDates[sp.id];
                    const dap = sp.plantingDate ? daysBetween(sp.plantingDate, today) : null;
                    const dac = lastCut ? daysBetween(lastCut, today) : null;
                    const cal = nextCal.get(sp.id);
                    const mainCreator = info ? [...info.creators.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
                    const risk = (info?.overdue ?? 0) > 0 || cal?.status === "overdue" ? "high" : sp.harvest.kind === "overdue" ? "mid" : !sp.areaRai ? "data" : "ok";
                    const waterPct = w && w.areaRai > 0 ? (w.currentRai / w.areaRai) * 100 : null;
                    return (
                      <tr key={sp.id} className="border-t border-[#E2E8F0] hover:bg-[#F4F7F6]">
                        <td className="sticky left-0 bg-white px-3 py-2">
                          <PlotLink id={sp.id} name={sp.name} />
                          <span className="block text-[11px] text-[#94A3B8]">{sp.cropType}</span>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{sp.areaRai > 0 ? num(sp.areaRai) : "N/A"}</td>
                        <td className="px-2 py-2 text-xs whitespace-nowrap text-[#334155]">
                          {dap === null ? <span className="text-[#94A3B8]">ไม่มีวันปลูก</span> : <>ปลูกมา {dap} วัน</>}
                          {dac !== null && <span className="block text-[#64748B]">หลังตัด {dac} วัน</span>}
                        </td>
                        {sp.stages.map((st) => (
                          <td key={st.index} className="px-1 py-1.5">
                            <button
                              type="button"
                              onClick={() => onDrill({ subPlot: sp.id, stage: String(st.index) })}
                              title={`แผน ${pct(st.plan)} · ${st.count} งาน`}
                              className={clsx("block w-full rounded-lg px-1.5 py-1.5 text-center text-xs font-semibold tabular-nums transition hover:ring-2 hover:ring-[#007F5F]/30", cellTone(st.actual, st.plan, st.count))}
                            >
                              {st.count ? pct(Math.min(100, st.actual)) : "–"}
                              <span className="block text-[10px] font-normal opacity-80">{st.count ? `${st.count} งาน` : "ยังไม่มี"}</span>
                            </button>
                          </td>
                        ))}
                        <td className="px-1 py-1.5">
                          <span className={clsx("block rounded-lg px-1.5 py-1.5 text-center text-xs font-semibold tabular-nums", waterPct === null ? "bg-slate-50 text-[#94A3B8]" : "bg-sky-50 text-[#0284C7]")}>
                            {waterPct === null ? "–" : pct(waterPct)}
                            <span className="block text-[10px] font-normal opacity-80">{w ? `ครบแล้ว ${w.completedRounds} รอบ` : "ยังไม่มี"}</span>
                          </span>
                        </td>
                        <td className="max-w-[160px] px-2 py-2 text-xs">
                          {info?.last ? (
                            <>
                              <span className="block truncate text-[#0F172A]">{info.last.taskName}</span>
                              <span className="text-[#64748B]">{formatThaiShortDate(entryDate(info.last) ?? today)}</span>
                            </>
                          ) : (
                            <span className="text-[#94A3B8]">–</span>
                          )}
                        </td>
                        <td className="max-w-[160px] px-2 py-2 text-xs">
                          {info?.next ? (
                            <>
                              <span className="block truncate text-[#0F172A]">{info.next.taskName}</span>
                              <span className="text-[#0EA5E9]">{formatThaiShortDate(info.next.planDate ?? today)}</span>
                            </>
                          ) : cal ? (
                            <>
                              <span className="block truncate text-[#0F172A]">{cal.name}</span>
                              <span className={cal.status === "overdue" ? "text-[#DC2626]" : "text-[#64748B]"}>
                                {cal.status === "overdue" ? `เลยกำหนด ${Math.abs(cal.daysToDue)} วัน` : formatThaiShortDate(cal.dueDate)}
                              </span>
                            </>
                          ) : (
                            <span className="text-[#94A3B8]">–</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-xs text-[#334155]">{mainCreator ?? <span className="text-[#94A3B8]">–</span>}</td>
                        <td className="px-2 py-2">
                          <span
                            className={clsx(
                              "inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                              risk === "high" && "bg-red-50 text-[#DC2626]",
                              risk === "mid" && "bg-amber-50 text-amber-800",
                              risk === "data" && "bg-slate-100 text-slate-600",
                              risk === "ok" && "bg-[#E8F5EE] text-[#064E3B]",
                            )}
                          >
                            {risk === "high" ? ((info?.overdue ?? 0) > 0 ? `ล่าช้า ${info?.overdue} งาน${cal?.status === "overdue" ? " + ปฏิทิน" : ""}` : "งานตามปฏิทินเลยกำหนด") : risk === "mid" ? "เลยกำหนดเก็บเกี่ยว" : risk === "data" ? "ไม่มีพื้นที่" : "ปกติ"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      <p className="text-[11px] text-[#94A3B8]">
        ช่อง % = พื้นที่ที่ทำแล้วของขั้นนั้น (สะสม) · สีเหลือง = ต่ำกว่าแผน · กดช่องเพื่อดูกิจกรรมของแปลงและขั้นนั้น · งานถัดไปมาจากวันแผนของกิจกรรม หรือปฏิทินงานแปลง
      </p>
    </div>
  );
}
