"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, PLAN_TYPES, planTypeOf, type ScheduledTask, workArea } from "@/lib/crop-tasks";
import { formatThaiShortDate } from "@/lib/format";
import { KindIcon, TaskStatusBadge } from "@/components/tasks/task-ui";

/** Step 35 "Plantation Smart Calendar": calendar / week / timeline / kanban views + weekly progress. */

export interface TaskGroup {
  key: string;
  tasks: ScheduledTask[];
  first: ScheduledTask;
  worst: ScheduledTask;
  area: number;
  doneArea: number;
}

export const STATUS_RANK = { overdue: 0, due: 1, upcoming: 2, done: 3 } as const;

/** Same template + same due date = one card (several plots). */
export function groupTasks(list: ScheduledTask[]): TaskGroup[] {
  const map = new Map<string, ScheduledTask[]>();
  for (const t of list) {
    const k = `${t.template.code}|${t.dueDate}`;
    const arr = map.get(k);
    if (arr) arr.push(t);
    else map.set(k, [t]);
  }
  return [...map.entries()].map(([key, tasks]) => {
    const worst = [...tasks].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status])[0];
    return {
      key,
      tasks,
      first: tasks[0],
      worst,
      area: tasks.reduce((s, t) => s + workArea(t.subPlot), 0),
      doneArea: tasks.reduce((s, t) => s + doneRaiOf(t), 0),
    };
  });
}

/** Rai done for a task: whole plot when recorded; a cut still in progress counts the rai cut so far (step 36). */
export function doneRaiOf(t: ScheduledTask): number {
  if (t.status === "done") return t.log?.skipped ? 0 : workArea(t.subPlot);
  if (t.template.kind === "cut" && t.subPlot.cutProgress) return Math.min(workArea(t.subPlot), t.subPlot.cutProgress.rai);
  return 0;
}

/** Category colours tid asked for: water blue, stump yellow, cut orange, fertilizer purple, replant teal, new planting green. */
export const PLAN_COLOR: Record<string, { bar: string; soft: string; text: string }> = {
  water: { bar: "#2563EB", soft: "#DBEAFE", text: "#1D4ED8" },
  stump: { bar: "#CA8A04", soft: "#FEF9C3", text: "#854D0E" },
  cut: { bar: "#EA580C", soft: "#FFEDD5", text: "#C2410C" },
  fertilizer: { bar: "#9333EA", soft: "#F3E8FF", text: "#7E22CE" },
  replant: { bar: "#0D9488", soft: "#CCFBF1", text: "#0F766E" },
  planting: { bar: "#16A34A", soft: "#DCFCE7", text: "#15803D" },
  // step 66: tillage jobs of the daily plan (same colours as the map and the daily report)
  disc3: { bar: "#7C2D12", soft: "#FFEDE5", text: "#7C2D12" },
  disc7: { bar: "#DB2777", soft: "#FCE7F3", text: "#9D174D" },
  rotary: { bar: "#0891B2", soft: "#CFFAFE", text: "#155E75" },
  other: { bar: "#64748B", soft: "#F1F5F9", text: "#475569" },
};

export const planColorOf = (t: ScheduledTask) => PLAN_COLOR[planTypeOf(t.template.kind)] ?? PLAN_COLOR.other;

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTHS_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const day = (iso: string) => Number(iso.slice(8, 10));

/** Monday of the week that holds `iso`. */
export function mondayOf(iso: string): string {
  return addDays(iso, -((dow(iso) + 6) % 7));
}

function NavHead({ label, onPrev, onNext, onToday, right }: { label: string; onPrev: () => void; onNext: () => void; onToday: () => void; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <button type="button" aria-label="ก่อนหน้า" onClick={onPrev} className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <p className="min-w-40 text-center font-semibold text-slate-900">{label}</p>
        <button type="button" aria-label="ถัดไป" onClick={onNext} className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
          <ChevronRight className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={onToday} className="ml-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
          วันนี้
        </button>
      </div>
      {right}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {PLAN_TYPES.filter((p) => p.id !== "other").map((p) => (
        <span key={p.id} className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-full" style={{ background: PLAN_COLOR[p.id].bar }} /> {p.short}
        </span>
      ))}
    </div>
  );
}

function Chip({ g, onClick, compact }: { g: TaskGroup; onClick: () => void; compact?: boolean }) {
  const c = planColorOf(g.first);
  const done = g.worst.status === "done";
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${g.first.template.name} · ${g.tasks.map((t) => t.subPlot.name).join(", ")}`}
      className={clsx("block w-full truncate rounded px-1.5 text-left text-[11px] leading-5 font-medium", done && "opacity-60 line-through decoration-white/70")}
      style={{ background: g.worst.status === "overdue" ? "#DC2626" : c.bar, color: "#fff" }}
    >
      {g.first.template.name}
      {!compact && <span className="font-normal opacity-90"> · {g.tasks.length}</span>}
    </button>
  );
}

/** Month grid; tasks sit on their due date. Clicking a day opens the list for that day. */
/** Step 41: a day plan shown on the month calendar (count + hand-added task names). */
export interface CalendarDayPlan {
  date: string;
  count: number;
  extras: string[];
}

export function CalendarMonth({
  tasks,
  today,
  onPickDay,
  onOpen,
  dayPlans = [],
}: {
  tasks: ScheduledTask[];
  today: string;
  onPickDay: (iso: string) => void;
  onOpen: (g: TaskGroup) => void;
  dayPlans?: CalendarDayPlan[];
}) {
  const planOf = new Map(dayPlans.map((p) => [p.date, p]));
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  const start = addDays(first, -dow(first));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const weeks = days[35].slice(0, 7) === month ? 6 : 5;
  const byDay = useMemo(() => {
    const m = new Map<string, TaskGroup[]>();
    for (const g of groupTasks(tasks)) m.set(g.first.dueDate, [...(m.get(g.first.dueDate) ?? []), g]);
    for (const list of m.values()) list.sort((a, b) => STATUS_RANK[a.worst.status] - STATUS_RANK[b.worst.status]);
    return m;
  }, [tasks]);
  const [y, mo] = month.split("-").map(Number);
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, mo - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <NavHead label={`${MONTHS_LONG[mo - 1]} ${y + 543}`} onPrev={() => shift(-1)} onNext={() => shift(1)} onToday={() => setMonth(today.slice(0, 7))} right={<Legend />} />
      <div className="grid grid-cols-7 gap-1 text-[11px]">
        {DOW.map((d) => (
          <p key={d} className="pb-1 text-center font-semibold text-slate-500">
            {d}
          </p>
        ))}
        {days.slice(0, weeks * 7).map((d) => {
          const list = byDay.get(d) ?? [];
          const out = d.slice(0, 7) !== month;
          return (
            <div
              key={d}
              role="button"
              tabIndex={0}
              aria-label={`ดูงานวันที่ ${day(d)}`}
              onClick={() => onPickDay(d)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPickDay(d)}
              className={clsx(
                "min-h-20 cursor-pointer rounded-lg border p-1 hover:border-emerald-300 hover:bg-emerald-50/30 sm:min-h-24",
                d === today ? "border-2 border-[#166534] bg-emerald-50/40" : "border-slate-100",
                out && "bg-slate-50/70 text-slate-400",
              )}
            >
              <p className="mb-0.5 w-full text-left font-medium text-slate-600">{day(d)}</p>
              {planOf.get(d) && (
                <div className="mb-0.5 space-y-0.5">
                  <p className="truncate rounded bg-emerald-700 px-1 py-px text-[10px] font-semibold text-white">📋 แผนรายวัน {planOf.get(d)!.count} งาน</p>
                  {planOf.get(d)!.extras.slice(0, 2).map((x, i) => (
                    <p key={i} className="truncate rounded bg-slate-100 px-1 py-px text-[10px] font-medium text-slate-700">
                      + {x}
                    </p>
                  ))}
                </div>
              )}
              <div className="space-y-0.5" onClick={(e) => e.stopPropagation()}>
                {list.slice(0, 3).map((g) => (
                  <Chip key={g.key} g={g} onClick={() => onOpen(g)} compact />
                ))}
                {list.length > 3 && (
                  <button type="button" onClick={() => onPickDay(d)} className="text-[10px] font-medium text-slate-500 hover:text-emerald-800">
                    +{list.length - 3} งาน
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Seven columns (Mon–Sun) of the chosen week. */
export function WeekBoard({ tasks, today, onOpen }: { tasks: ScheduledTask[]; today: string; onOpen: (g: TaskGroup) => void }) {
  const [start, setStart] = useState(mondayOf(today));
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const groups = useMemo(() => groupTasks(tasks), [tasks]);
  const end = days[6];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <NavHead
        label={`${day(start)} ${MONTHS[Number(start.slice(5, 7)) - 1]} – ${day(end)} ${MONTHS[Number(end.slice(5, 7)) - 1]} ${Number(end.slice(0, 4)) + 543}`}
        onPrev={() => setStart(addDays(start, -7))}
        onNext={() => setStart(addDays(start, 7))}
        onToday={() => setStart(mondayOf(today))}
        right={<Legend />}
      />
      <div className="grid gap-2 md:grid-cols-7">
        {days.map((d) => {
          const list = groups.filter((g) => g.first.dueDate === d).sort((a, b) => STATUS_RANK[a.worst.status] - STATUS_RANK[b.worst.status]);
          return (
            <div key={d} className={clsx("rounded-xl border p-2", d === today ? "border-2 border-[#166534] bg-emerald-50/40" : "border-slate-100 bg-slate-50/50")}>
              <p className="mb-1.5 text-xs font-semibold text-slate-600">
                {DOW[dow(d)]} {day(d)}
                {list.length > 0 && <span className="ml-1 font-normal text-slate-400">({list.length})</span>}
              </p>
              <div className="space-y-1.5">
                {list.length === 0 && <p className="text-[11px] text-slate-400">—</p>}
                {list.map((g) => {
                  const c = planColorOf(g.first);
                  return (
                    <button key={g.key} type="button" onClick={() => onOpen(g)} className="block w-full rounded-lg border-l-4 bg-white px-2 py-1.5 text-left shadow-sm hover:shadow" style={{ borderColor: g.worst.status === "overdue" ? "#DC2626" : c.bar }}>
                      <p className="truncate text-xs font-semibold text-slate-800">{g.first.template.name}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {g.tasks.length} แปลง · {rai(g.area)} ไร่
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Gantt-style bars over the window each task can be done in. */
export function GanttView({ groups, today, onOpen }: { groups: TaskGroup[]; today: string; onOpen: (g: TaskGroup) => void }) {
  const SPAN = 35;
  const [start, setStart] = useState(addDays(today, -7));
  const days = Array.from({ length: SPAN }, (_, i) => addDays(start, i));
  const end = days[SPAN - 1];
  const rows = groups.filter((g) => g.first.windowEnd >= start && g.first.windowStart <= end).slice(0, 80);
  const pos = (iso: string) => Math.min(SPAN, Math.max(0, Math.round((Date.parse(iso) - Date.parse(start)) / 86_400_000)));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <NavHead
        label={`${formatThaiShortDate(start)} – ${formatThaiShortDate(end)}`}
        onPrev={() => setStart(addDays(start, -14))}
        onNext={() => setStart(addDays(start, 14))}
        onToday={() => setStart(addDays(today, -7))}
        right={<p className="text-[11px] text-slate-500">แถบ = ช่วงที่ทำได้ · จุด = วันครบกำหนด · เส้นเขียว = วันนี้</p>}
      />
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">ไม่มีงานในช่วงนี้</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-[220px_1fr] text-[10px] text-slate-400">
              <span />
              <div className="relative grid" style={{ gridTemplateColumns: `repeat(${SPAN}, 1fr)` }}>
                {days.map((d) => (
                  <span key={d} className={clsx("text-center", d === today && "font-bold text-emerald-700")}>
                    {dow(d) === 1 || d === start ? `${day(d)}/${Number(d.slice(5, 7))}` : day(d)}
                  </span>
                ))}
              </div>
            </div>
            {rows.map((g) => {
              const c = planColorOf(g.first);
              const a = pos(g.first.windowStart);
              const b = pos(addDays(g.first.windowEnd, 1));
              const due = pos(g.first.dueDate);
              const color = g.worst.status === "overdue" ? "#DC2626" : g.worst.status === "done" ? "#16A34A" : c.bar;
              return (
                <button key={g.key} type="button" onClick={() => onOpen(g)} className="grid w-full grid-cols-[220px_1fr] items-center border-t border-slate-100 py-1 text-left hover:bg-slate-50">
                  <span className="flex min-w-0 items-center gap-2 pr-2">
                    <KindIcon kind={g.first.template.kind} className="size-6 rounded-md [&_svg]:size-3.5" />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-slate-800">{g.first.template.name}</span>
                      <span className="block truncate text-[10px] text-slate-500">{g.tasks.map((t) => t.subPlot.name).join(", ")}</span>
                    </span>
                  </span>
                  <span className="relative block h-6">
                    <span className="absolute inset-y-0 w-px bg-emerald-600" style={{ left: `${((pos(today) + 0.5) / SPAN) * 100}%` }} />
                    <span className="absolute top-1.5 h-3 rounded-full opacity-85" style={{ left: `${(a / SPAN) * 100}%`, width: `${Math.max(1, b - a) / SPAN * 100}%`, background: color }} />
                    {g.first.dueDate >= start && g.first.dueDate <= end && (
                      <span className="absolute top-1 size-4 -translate-x-1/2 rounded-full border-2 border-white" style={{ left: `${((due + 0.5) / SPAN) * 100}%`, background: color }} />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** Four status columns. */
export function KanbanBoard({ tasks, today, onOpen }: { tasks: ScheduledTask[]; today: string; onOpen: (g: TaskGroup) => void }) {
  const weekEnd = addDays(today, 7);
  const groups = useMemo(() => groupTasks(tasks), [tasks]);
  const cols: { id: string; label: string; tone: string; list: TaskGroup[] }[] = [
    { id: "overdue", label: "เลยกำหนด", tone: "#DC2626", list: groups.filter((g) => g.worst.status === "overdue") },
    { id: "due", label: "ทำได้ตอนนี้", tone: "#D97706", list: groups.filter((g) => g.worst.status === "due") },
    { id: "upcoming", label: "7 วันข้างหน้า", tone: "#2563EB", list: groups.filter((g) => g.worst.status === "upcoming" && g.first.windowStart <= weekEnd) },
    { id: "done", label: "เสร็จแล้ว (14 วันล่าสุด)", tone: "#16A34A", list: groups.filter((g) => g.worst.status === "done" && g.tasks.some((t) => t.log && t.log.doneDate >= addDays(today, -14))) },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {cols.map((c) => (
        <div key={c.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
          <p className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-slate-800">
            <span className="size-2.5 rounded-full" style={{ background: c.tone }} /> {c.label}
            <span className="ml-auto rounded-full bg-white px-2 text-xs text-slate-500 ring-1 ring-slate-200">{c.list.length}</span>
          </p>
          <div className="max-h-[560px] space-y-2 overflow-y-auto">
            {c.list.length === 0 && <p className="px-1 py-4 text-center text-xs text-slate-400">ไม่มีงาน</p>}
            {c.list
              .sort((a, b) => a.first.dueDate.localeCompare(b.first.dueDate))
              .map((g) => (
                <button key={g.key} type="button" onClick={() => onOpen(g)} className="block w-full rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-sm hover:shadow">
                  <span className="flex items-center gap-2">
                    <KindIcon kind={g.first.template.kind} className="size-7 rounded-lg [&_svg]:size-4" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{g.first.template.name}</span>
                  </span>
                  <span className="mt-1 block truncate text-xs text-slate-500">
                    {g.tasks.map((t) => t.subPlot.name).join(", ")} · {rai(g.area)} ไร่
                  </span>
                  <span className="mt-1.5 flex items-center justify-between gap-2">
                    <TaskStatusBadge task={g.worst} today={today} />
                    {g.tasks.some((t) => t.assignment) && <span className="truncate text-[11px] text-sky-700">{g.tasks.find((t) => t.assignment)!.assignment!.assigneeName}</span>}
                  </span>
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * This week (Mon–Sun): tasks due this week, how many are recorded, and area done per plan type.
 * Task-count rate and area rate are shown separately; nothing due = N/A (no made-up numbers).
 */
export function WeeklyProgress({ tasks, today, costThisWeek }: { tasks: ScheduledTask[]; today: string; costThisWeek: number | null }) {
  const start = mondayOf(today);
  const end = addDays(start, 6);
  const week = tasks.filter((t) => t.dueDate >= start && t.dueDate <= end);
  const done = week.filter((t) => t.status === "done").length;
  const pct = week.length ? Math.round((done / week.length) * 100) : null;
  const rows = PLAN_TYPES.map((p) => {
    const list = week.filter((t) => planTypeOf(t.template.kind) === p.id);
    const area = list.reduce((s, t) => s + workArea(t.subPlot), 0);
    const doneArea = list.reduce((s, t) => s + doneRaiOf(t), 0);
    return { ...p, count: list.length, area, doneArea };
  }).filter((r) => r.count > 0);
  const late = week.filter((t) => t.status === "overdue").length;
  const R = 15.9;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="wk-title">
      <h2 id="wk-title" className="font-semibold text-slate-900">
        สรุปความก้าวหน้าสัปดาห์นี้{" "}
        <span className="text-sm font-normal text-slate-500">
          ({formatThaiShortDate(start)} – {formatThaiShortDate(end)})
        </span>
      </h2>
      {week.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">N/A · ไม่มีงานที่ครบกำหนดในสัปดาห์นี้</p>
      ) : (
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
          <svg viewBox="0 0 42 42" className="mx-auto size-32 shrink-0" role="img" aria-label={`งานเสร็จ ${pct}%`}>
            <circle cx="21" cy="21" r={R} fill="none" stroke="#E2E8F0" strokeWidth="5" />
            <circle cx="21" cy="21" r={R} fill="none" stroke="#22C55E" strokeWidth="5" strokeDasharray={`${pct} ${100 - (pct ?? 0)}`} strokeDashoffset="25" pathLength={100} strokeLinecap="round" />
            <text x="21" y="22" textAnchor="middle" fontSize="8" fontWeight="700" fill="#166534">
              {pct}%
            </text>
            <text x="21" y="27.5" textAnchor="middle" fontSize="3" fill="#64748B">
              งานเสร็จ {done}/{week.length}
            </text>
          </svg>
          <div className="min-w-0 flex-1 space-y-2">
            {rows.map((r) => {
              const p = r.area ? Math.round((r.doneArea / r.area) * 100) : null;
              return (
                <div key={r.id} className="text-xs">
                  <p className="flex justify-between text-slate-700">
                    <span className="font-medium">{r.short}</span>
                    <span className="text-slate-500 tabular-nums">
                      {rai(r.doneArea)}/{rai(r.area)} ไร่ · {p === null ? "N/A" : `${p}%`}
                    </span>
                  </p>
                  <div className="mt-1 h-2 rounded-full bg-slate-100">
                    <div className="h-2 rounded-full" style={{ width: `${p ?? 0}%`, background: PLAN_COLOR[r.id].bar }} />
                  </div>
                </div>
              );
            })}
            <p className="pt-1 text-[11px] text-slate-500">
              {late ? <span className="font-medium text-[#DC2626]">เลยกำหนด {late} งาน · </span> : null}
              ต้นทุนที่ผูกกับรายงานสัปดาห์นี้ {costThisWeek === null ? "N/A" : `฿${Math.round(costThisWeek).toLocaleString("th-TH")}`} · % งาน = จำนวนงาน, % ไร่ = พื้นที่
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
