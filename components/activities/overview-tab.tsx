"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  AlertOctagon,
  CalendarClock,
  ChevronDown,
  CircleCheck,
  ClipboardList,
  Clock,
  Droplets,
  Info,
  Layers,
  Map as MapIcon,
  Scissors,
  Sprout,
  Target,
  Tractor,
  TriangleAlert,
  Truck,
  Wallet,
  Wheat,
  Wrench,
} from "lucide-react";
import { KpiCard } from "@/components/deliveries/kpi-card";
import { ActivityChartsLazy } from "@/components/activities/activity-charts-lazy";
import { NA, baht, num, num2, pct } from "@/components/activities/act-format";
import type { ActivityEntry, CalendarTask } from "@/lib/activities";
import { daysLate, derivedStatus, entryDate, type ActAlert, type ActFilters, type OverviewStats, type PipelineStage, type Severity } from "@/lib/activity-dashboard";
import { DerivedStatusBadge } from "@/components/activities/derived-status-badge";
import { formatThaiShortDate } from "@/lib/format";
import { costKindOf } from "@/lib/cost-kind";

export type ActTab = "overview" | "list" | "plots" | "water" | "harvest" | "cost";

const STAGE_ICON = [Tractor, Sprout, Droplets, Scissors, Truck, Wrench];

const SEV: Record<Severity, { box: string; icon: typeof Info; label: string }> = {
  critical: { box: "border-red-200 bg-red-50 text-[#991B1B]", icon: AlertOctagon, label: "วิกฤต" },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: TriangleAlert, label: "เตือน" },
  info: { box: "border-sky-200 bg-sky-50 text-sky-900", icon: Info, label: "ข้อมูล" },
};
const GROUP_LABEL = { schedule: "กำหนดเวลา", operation: "การปฏิบัติงาน", quality: "คุณภาพข้อมูล" } as const;

function Card({ title, icon: Icon, children, right, className }: { title: string; icon: typeof Info; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5", className)}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
          <Icon className="size-5 text-[#007F5F]" aria-hidden /> {title}
        </h2>
        {right}
      </header>
      {children}
    </section>
  );
}

export function OverviewTab({
  stats,
  pipeline,
  stageCost,
  alerts,
  entries,
  today,
  from,
  to,
  upcoming,
  calendar,
  onDrill,
  onTab,
  focus,
  recent,
}: {
  /** Step 29b (ตามภาพตัวอย่าง): การ์ดให้น้ำของแปลงที่เลือก/ทั้งหมด และงานที่ต้องติดตาม */
  focus: { title: string; area: number; watered: number; roundNote: string; harvestRai: number | null; harvestTons: number | null };
  recent: ActivityEntry[];
  stats: OverviewStats;
  pipeline: PipelineStage[];
  /** Step 69: ค่าใช้จ่ายตามขั้นตอน (ช่วงวันที่/แปลงตามตัวกรอง) · null = ไม่มีสิทธิ์ดู */
  stageCost: Map<string, number> | null;
  alerts: ActAlert[];
  entries: ActivityEntry[];
  today: string;
  from: string;
  to: string;
  upcoming: ActivityEntry[];
  calendar: CalendarTask[];
  onDrill: (patch: Partial<ActFilters>, tab?: ActTab) => void;
  onTab: (tab: ActTab) => void;
}) {
  const [more, setMore] = useState(false);
  const runAlert = (a: ActAlert) => {
    if (a.action.kind === "filter") onDrill(a.action.patch, a.action.tab);
    else if (a.action.kind === "tab") onTab(a.action.tab);
  };

  return (
    <div className="space-y-5">
      {/* KPI หลัก */}
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={ClipboardList} title="กิจกรรมทั้งหมด" value={num(stats.total, 0)} unit="งาน" sub={`มีแผน ${num(stats.applicable, 0)} งาน`} tone="dark" onClick={() => onDrill({ status: "" }, "list")} />
        <KpiCard icon={CircleCheck} title="เสร็จสิ้น" value={num(stats.done, 0)} unit="งาน" sub={`อัตราสำเร็จ ${pct(stats.completionRate)} ของงานที่มีแผน`} tone="green" onClick={() => onDrill({ status: "done" }, "list")} />
        <KpiCard icon={Clock} title="กำลังดำเนินการ" value={num(stats.active, 0)} unit="งาน" sub={`ยังไม่เริ่ม ${num(stats.planned, 0)} งาน`} tone="blue" onClick={() => onDrill({ status: "active" }, "list")} />
        <KpiCard icon={TriangleAlert} title="ล่าช้า" value={num(stats.overdue, 0)} unit="งาน" sub="เลยวันแผนแล้วยังไม่เสร็จ" tone={stats.overdue ? "red" : "green"} onClick={() => onDrill({ status: "overdue" }, "list")} />
        <KpiCard
          icon={Target}
          title="ผลงานเทียบแผน (ไร่)"
          value={pct(stats.areaAchievement)}
          sub={stats.planRai > 0 ? `คงเหลือ ${num(stats.remainingRai)} ไร่ จากแผน ${num(stats.planRai)} ไร่` : "ยังไม่มีไร่ตามแผน"}
          tone="dark"
          onClick={() => onTab("plots")}
        />
        <KpiCard
          icon={Wheat}
          title="ผลผลิตเก็บเกี่ยว"
          value={stats.harvestTons === null ? NA : num2(stats.harvestTons)}
          unit={stats.harvestTons === null ? undefined : "ตัน"}
          sub={stats.deliveredTons === null ? "ยังไม่มีการส่งมอบในช่วงนี้" : `ส่งลูกค้า ${num2(stats.deliveredTons)} ตัน · ${stats.dnCount} ใบ`}
          tone="green"
          onClick={() => onTab("harvest")}
        />
        <KpiCard
          icon={Droplets}
          title="ให้น้ำแล้ว (ไม่ซ้ำ)"
          value={stats.waterPlots ? num(stats.waterRaiUnique) : NA}
          unit={stats.waterPlots ? "ไร่" : undefined}
          sub={stats.waterPlots ? `${pct((stats.waterRaiUnique / (stats.totalArea || 1)) * 100)} ของพื้นที่ · สะสม ${num(stats.waterRaiCumulative)} ไร่` : "ยังไม่มีการให้น้ำในช่วงนี้"}
          tone="blue"
          onClick={() => onTab("water")}
        />
        <KpiCard
          icon={Wallet}
          title="ค่าใช้จ่ายกิจกรรม"
          value={baht(stats.activityCost)}
          sub={stats.activityCost === null ? "อ่านค่าใช้จ่ายไม่ได้" : "จากหน้าค่าใช้จ่าย · ไม่รวมค่าหญ้าอัตโนมัติ"}
          tone="amber"
          onClick={() => onTab("cost")}
        />
      </div>

      {/* KPI รอง */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white">
        <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-[#0F172A]">
          <span className="flex items-center gap-2">
            <Layers className="size-4 text-[#007F5F]" aria-hidden /> ตัวชี้วัดเพิ่มเติม (พื้นที่ · ผลผลิต · ต้นทุนต่อหน่วย)
          </span>
          <ChevronDown className={clsx("size-4 transition", more && "rotate-180")} aria-hidden />
        </button>
        {more && (
          <dl className="grid grid-cols-2 gap-px border-t border-[#E2E8F0] bg-[#E2E8F0] sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                ["พื้นที่ทั้งหมด", `${num(stats.totalArea)} ไร่`, "แปลงย่อยในขอบเขต"],
                ["พื้นที่ที่มีการผลิต", `${num(stats.activeArea)} ไร่`, "มีวันปลูกหรือมีกิจกรรม"],
                ["พื้นที่ตามแผน", stats.planRai > 0 ? `${num(stats.planRai)} ไร่` : NA, "ไร่ตามแผน (สะสมทุกงาน)"],
                ["พื้นที่ทำจริง", `${num(stats.actualRai)} ไร่`, "ไร่ทำจริง (สะสมทุกงาน)"],
                ["พื้นที่เก็บเกี่ยว (ไม่ซ้ำ)", stats.harvestRaiUnique > 0 ? `${num(stats.harvestRaiUnique)} ไร่` : NA, `สะสม ${num(stats.harvestRaiCumulative)} ไร่`],
                ["Yield ต่อรอบตัด", stats.yieldPerRound === null ? NA : `${num2(stats.yieldPerRound)} ตัน/ไร่`, stats.rowsWithoutRai ? `ไม่รวม ${num2(stats.tonsWithoutRai)} ตันที่ไม่มีไร่` : "ตัน ÷ ไร่ที่ตัด"],
                ["ปริมาณส่งมอบ", stats.deliveredTons === null ? NA : `${num2(stats.deliveredTons)} ตัน`, `${stats.dnCount} ใบส่งมอบ`],
                ["ผลิตภาพแรงงาน", stats.res.raiPerManDay === null ? NA : `${num(stats.res.raiPerManDay)} ไร่/คน-วัน`, stats.res.manDays ? `${num(stats.res.manDays, 0)} คน-วัน` : "ยังไม่มีข้อมูลแรงงาน"],
                ["ผลิตภาพเครื่องจักร", stats.res.raiPerMachineHour === null ? NA : `${num(stats.res.raiPerMachineHour)} ไร่/ชม.`, stats.res.machineHours ? `${num(stats.res.machineHours)} ชม.เครื่อง` : "ยังไม่มีชั่วโมงเครื่อง"],
                ["ต้นทุนต่อไร่", stats.costPerRaiTotal === null ? NA : `${baht(stats.costPerRaiTotal)}/ไร่`, "ค่ากิจกรรม ÷ พื้นที่ทั้งหมด"],
                ["ต้นทุนต่อตัน", stats.costPerTon === null ? NA : `${baht(stats.costPerTon)}/ตัน`, "ค่ากิจกรรม ÷ ตันที่ส่งลูกค้า"],
                ["ค่าหญ้าอัตโนมัติ", baht(stats.grassCost), "แยกจากค่ากิจกรรม"],
              ] as const
            ).map(([k, v, s]) => (
              <div key={k} className="bg-white px-4 py-3">
                <dt className="text-xs text-[#64748B]">{k}</dt>
                <dd className="mt-0.5 text-lg font-bold text-[#0F172A] tabular-nums">{v}</dd>
                <dd className="text-[11px] text-[#94A3B8]">{s}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {/* ขั้นตอนงานแปลง */}
      <Card
        title="ขั้นตอนงานแปลง (Work Pipeline)"
        icon={Sprout}
        right={<span className="text-xs text-[#64748B]">แถบ = % พื้นที่ทำแล้ว (สะสม) · ขีดฟ้า = แผน · กดเพื่อดูรายการ</span>}
      >
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {pipeline.map((s) => {
            const invest = costKindOf(s.name) !== "operating";
            const cost = stageCost?.get(s.name) ?? 0;
            const Icon = STAGE_ICON[s.index] ?? Sprout;
            const tone = s.overdue ? "text-[#DC2626]" : s.count === 0 ? "text-[#94A3B8]" : s.active ? "text-sky-700" : "text-[#007F5F]";
            const label = s.count === 0 ? "ยังไม่มีงาน" : s.overdue ? `ล่าช้า ${s.overdue}` : s.active || s.planned ? "กำลังดำเนินการ" : "เสร็จสิ้น";
            return (
              <li key={s.index}>
                <button
                  type="button"
                  onClick={() => onDrill({ stage: String(s.index) }, "list")}
                  className="relative h-full w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3 text-left transition hover:border-[#007F5F]/40 hover:bg-[#E8F5EE]"
                >
                  <span className="flex items-center gap-2">
                    <span className="grid size-9 place-items-center rounded-full bg-white text-[#007F5F] ring-1 ring-[#E2E8F0]">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs text-[#64748B]">
                        ขั้นที่ {s.index + 1}
                        {invest && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">เงินลงทุน</span>}
                      </span>
                      <span className="block truncate font-semibold text-[#0F172A]">{s.name}</span>
                    </span>
                  </span>
                  <span className={clsx("mt-2 block text-xs font-medium", tone)}>{label}</span>
                  {s.areaPercent !== null && <span className="relative mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-200">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[#10B981]" style={{ width: `${Math.min(100, s.areaPercent ?? 0)}%` }} />
                    {s.planPercent !== null && s.planPercent > 0 && <span className="absolute inset-y-0 w-0.5 bg-[#0EA5E9]" style={{ left: `calc(${Math.min(100, s.planPercent)}% - 1px)` }} />}
                  </span>}
                  <span className="mt-1 flex justify-between text-[11px] text-[#64748B] tabular-nums">
                    <span>{s.areaPercent === null ? "นับเป็นงาน" : pct(s.areaPercent)}</span>
                    <span>
                      {s.count} งาน · {s.plots} แปลง
                    </span>
                  </span>
                  <span className="mt-1 block text-[11px] text-[#94A3B8] tabular-nums">
                    เสร็จ {s.done} · ทำอยู่ {s.active} · รอเริ่ม {s.planned}
                  </span>
                  {stageCost && (invest || cost > 0) && (
                    <span className="mt-1.5 block border-t border-[#E2E8F0] pt-1.5 text-xs text-[#334155] tabular-nums">
                      ต้นทุน <strong className="text-[#0F172A]">{baht(cost)}</strong>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-[11px] text-[#94A3B8]">
          หญ้าเนเปียร์ตัดได้หลายรอบ: หลังเก็บเกี่ยว งานบำรุงรักษาและเก็บเกี่ยวรอบใหม่จะนับต่อในขั้นที่ 3–4 · ขั้นที่ 6 งานซ่อมนับเป็นจำนวนงาน ไม่รวมใน % ความคืบหน้าแปลง (รอบตัดดูได้ที่แท็บ “การเก็บเกี่ยว” และหน้าปฏิทินงานแปลง)
        </p>
      </Card>

      {/* ตามภาพตัวอย่าง: ความคืบหน้าการให้น้ำ + งานที่ต้องติดตาม */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`ความคืบหน้าการให้น้ำ : ${focus.title}`} icon={Droplets}>
          {focus.area > 0 ? (
            <>
              <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
                <div>
                  <span className="rounded-full bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-semibold text-[#064E3B]">พื้นที่ให้น้ำจริง</span>
                  <p className="mt-1 text-2xl font-bold text-[#064E3B] tabular-nums">
                    {num(focus.watered)} / {num(focus.area)} <span className="text-base">ไร่</span>
                  </p>
                </div>
                <div className="border-l border-[#E2E8F0] pl-8">
                  <p className="text-xs text-[#64748B]">ความคืบหน้าจริง</p>
                  <p className="text-3xl font-bold text-[#007F5F] tabular-nums">{pct((focus.watered / focus.area) * 100)}</p>
                </div>
              </div>
              <div className="relative mt-4 h-6 overflow-hidden rounded-full bg-[#BAE6FD]/60">
                <div className="flex h-full items-center justify-end rounded-full bg-[#10B981] pr-2 text-[11px] font-bold text-white" style={{ width: `${Math.max(6, Math.min(100, (focus.watered / focus.area) * 100))}%` }}>
                  {pct((focus.watered / focus.area) * 100)}
                </div>
                <span className="absolute top-1/2 right-2 -translate-y-1/2 text-[11px] font-semibold text-[#0369A1]">100%</span>
              </div>
              <p className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-[#10B981]" /> ให้น้ำแล้ว {num(focus.watered)} ไร่
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-[#BAE6FD]" /> พื้นที่ทั้งหมด {num(focus.area)} ไร่
                </span>
                <span>{focus.roundNote}</span>
              </p>
            </>
          ) : (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-[#64748B]">ไม่มีข้อมูลพื้นที่แปลง</p>
          )}
        </Card>
        <Card title="งานที่ต้องติดตาม" icon={ClipboardList}>
          <div className="space-y-2">
            <button type="button" onClick={() => onTab("water")} className="flex w-full items-center justify-between rounded-xl bg-[#E8F5EE]/70 px-4 py-3 text-left transition hover:bg-[#E8F5EE]">
              <span>
                <span className="block text-xs text-[#64748B]">งานให้น้ำ (คงเหลือในรอบนี้)</span>
                <span className="text-2xl font-bold text-[#064E3B] tabular-nums">
                  {focus.area > 0 ? num(Math.max(focus.area - focus.watered, 0)) : NA} <span className="text-base">ไร่</span>
                </span>
              </span>
              <ChevronDown className="size-5 -rotate-90 text-[#64748B]" aria-hidden />
            </button>
            <button type="button" onClick={() => onTab("harvest")} className="flex w-full items-center justify-between rounded-xl bg-[#E8F5EE]/70 px-4 py-3 text-left transition hover:bg-[#E8F5EE]">
              <span>
                <span className="block text-xs text-[#64748B]">พื้นที่เก็บเกี่ยว (ตามการส่งมอบ)</span>
                <span className="text-2xl font-bold text-[#064E3B] tabular-nums">
                  {focus.harvestRai === null ? NA : num(focus.harvestRai)} <span className="text-base">ไร่</span>
                </span>
                {focus.harvestTons !== null && <span className="ml-2 text-xs text-[#64748B]">{num2(focus.harvestTons)} ตัน</span>}
              </span>
              <ChevronDown className="size-5 -rotate-90 text-[#64748B]" aria-hidden />
            </button>
            <button type="button" onClick={() => onDrill({ status: "overdue" }, "list")} className="flex w-full items-center justify-between rounded-xl bg-red-50/70 px-4 py-3 text-left transition hover:bg-red-50">
              <span>
                <span className="block text-xs text-[#64748B]">งานล่าช้าที่ต้องเร่ง</span>
                <span className="text-2xl font-bold text-[#DC2626] tabular-nums">
                  {num(stats.overdue, 0)} <span className="text-base">งาน</span>
                </span>
              </span>
              <ChevronDown className="size-5 -rotate-90 text-[#64748B]" aria-hidden />
            </button>
          </div>
        </Card>
      </div>

      {/* แผน vs จริง */}
      <ActivityChartsLazy entries={entries} today={today} from={from} to={to} onPlot={(id) => onDrill({ subPlot: id }, "list")} />

      <div className="grid gap-5 lg:grid-cols-5">
        {/* ศูนย์แจ้งเตือน */}
        <Card title="ศูนย์แจ้งเตือน" icon={TriangleAlert} className="lg:col-span-3" right={<span className="text-xs text-[#64748B]">{alerts.length} เรื่อง</span>}>
          {alerts.length === 0 ? (
            <p className="rounded-xl bg-[#E8F5EE] px-4 py-6 text-center text-sm text-[#064E3B]">ไม่มีเรื่องที่ต้องติดตามในช่วงนี้</p>
          ) : (
            <ul className="space-y-2">
              {alerts.map((a) => {
                const s = SEV[a.severity];
                const body = (
                  <>
                    <s.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 font-semibold">
                        {a.title}
                        <span className="rounded-full bg-white/70 px-1.5 text-[11px] font-medium">{GROUP_LABEL[a.group]}</span>
                      </span>
                      <span className="block text-xs opacity-80">{a.detail}</span>
                    </span>
                    <span className="shrink-0 text-lg font-bold tabular-nums">{a.count.toLocaleString("th-TH")}</span>
                  </>
                );
                const cls = clsx("flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition hover:brightness-95", s.box);
                return (
                  <li key={a.id}>
                    {a.action.kind === "link" ? (
                      <Link href={a.action.href} className={cls}>
                        {body}
                      </Link>
                    ) : (
                      <button type="button" onClick={() => runAlert(a)} className={cls}>
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-[#94A3B8]">การแจ้งเตือนเรื่องต้นทุนเกินเป้า / Yield ต่ำกว่าเป้า จะเปิดได้เมื่อตั้งค่าเป้าหมายแล้ว (รออนุมัติ)</p>
        </Card>

        {/* งานที่ต้องทำถัดไป */}
        <Card title="งานที่ต้องทำถัดไป" icon={CalendarClock} className="lg:col-span-2" right={<Link href="/tasks" className="text-xs font-medium text-[#007F5F] hover:underline">ปฏิทินงานแปลง →</Link>}>
          {upcoming.length === 0 && calendar.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-[#64748B]">ยังไม่มีงานที่วางแผนไว้ล่วงหน้า</p>
          ) : (
            <ul className="divide-y divide-[#E2E8F0]">
              {upcoming.slice(0, 6).map((e) => (
                <li key={e.key} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-[#0F172A]">{e.taskName}</span>
                    <span className="block truncate text-xs text-[#64748B]">{e.plots.map((p) => p.subPlotName).join(", ")}</span>
                  </span>
                  <span className="shrink-0 rounded-lg bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 tabular-nums">{e.planDate ? formatThaiShortDate(e.planDate) : "–"}</span>
                </li>
              ))}
              {calendar.slice(0, 6).map((t) => (
                <li key={t.key} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 truncate font-medium text-[#0F172A]">
                      <MapIcon className="size-3.5 shrink-0 text-[#94A3B8]" aria-hidden /> {t.name}
                    </span>
                    <span className="block truncate text-xs text-[#64748B]">{t.subPlotName} · ตามอายุพืช</span>
                  </span>
                  <span
                    className={clsx(
                      "shrink-0 rounded-lg px-2 py-0.5 text-xs font-medium tabular-nums",
                      t.status === "overdue" ? "bg-red-50 text-[#DC2626]" : t.status === "due" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {t.status === "overdue" ? `เลย ${Math.abs(t.daysToDue)} วัน` : t.daysToDue === 0 ? "วันนี้" : formatThaiShortDate(t.dueDate)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* ตามภาพตัวอย่าง: รายการกิจกรรมล่าสุด */}
      <Card title="รายการกิจกรรมล่าสุด" icon={ClipboardList} right={<button type="button" onClick={() => onTab("list")} className="text-xs font-medium text-[#007F5F] hover:underline">ดูทั้งหมด →</button>}>
        {recent.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-[#64748B]">ยังไม่มีกิจกรรม</p>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-[#F1F5F4] text-left text-xs text-[#334155]">
                <tr>
                  <th className="rounded-l-lg px-3 py-2 font-semibold">วันที่</th>
                  <th className="px-3 py-2 font-semibold">ประเภทกิจกรรม</th>
                  <th className="px-3 py-2 font-semibold">รายละเอียด / เลขที่เอกสาร</th>
                  <th className="px-3 py-2 font-semibold">แปลง</th>
                  <th className="px-3 py-2 font-semibold">ปริมาณ / พื้นที่</th>
                  <th className="px-3 py-2 font-semibold">สถานะ</th>
                  <th className="rounded-r-lg px-3 py-2 font-semibold">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((e) => {
                  const Icon = STAGE_ICON[e.stageIndex] ?? Sprout;
                  const st = derivedStatus(e, today);
                  return (
                    <tr key={e.key} className="border-b border-[#E2E8F0] last:border-0 hover:bg-[#F4F7F6]">
                      <td className="px-3 py-2.5 whitespace-nowrap text-[#334155] tabular-nums">{entryDate(e) ? formatThaiShortDate(entryDate(e) as string) : "–"}</td>
                      <td className="px-3 py-2.5">
                        <span className={clsx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", e.stageIndex === 2 ? "bg-sky-50 text-sky-800" : "bg-[#E8F5EE] text-[#064E3B]")}>
                          <Icon className="size-3.5" aria-hidden /> {e.stageName}
                        </span>
                      </td>
                      <td className="max-w-[260px] truncate px-3 py-2.5 text-[#0F172A]">{e.taskName}</td>
                      <td className="max-w-[140px] truncate px-3 py-2.5 text-[#334155]">{e.plots.map((p) => p.subPlotName).join(", ")}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        {e.totalTons !== null ? (
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Truck className="size-3.5 text-[#64748B]" aria-hidden /> {num2(e.totalTons)} ตัน
                          </span>
                        ) : (
                          <span>
                            {num(e.doneRai)} / {num(e.totalArea)} ไร่
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <DerivedStatusBadge status={st} late={daysLate(e, today)} />
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#64748B]">{e.deliveryId ? "อัตโนมัติจากการส่งมอบ" : (e.details?.issueNote ?? e.details?.contractor ?? "-")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
