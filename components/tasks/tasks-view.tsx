"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { PlotLink } from "@/components/plots/plot-link";
import Link from "next/link";
import { CalendarDays, CircleCheck, ClipboardCheck, FileText, ListChecks, PlusCircle, Mail, MailWarning, Repeat, Scissors, Search, Sprout, UserPlus, UserRound } from "lucide-react";
import { Button, inputClass } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { KindIcon, TaskStatusBadge, windowLabel } from "@/components/tasks/task-ui";
import { TaskRecordForm } from "@/components/tasks/task-record-form";
import { PlantingDateForm } from "@/components/tasks/planting-date-form";
import { TaskAssignForm, type AssignablePerson } from "@/components/tasks/task-assign-form";
import dynamic from "next/dynamic";

// Photo upload + map code loads only when someone opens the report form.
const TaskReportForm = dynamic(() => import("@/components/tasks/task-report-form").then((m) => m.TaskReportForm), {
  ssr: false,
  loading: () => <p className="py-8 text-center text-sm text-slate-500">กำลังโหลดฟอร์ม…</p>,
});

export type { AssignablePerson };
import { addDays, currentCycle, logSummary, type CropTaskData, type ScheduledTask } from "@/lib/crop-tasks";
import { CutTaskSettings } from "@/components/tasks/cut-task-settings";
import { daysBetween, formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";

type Tab = "todo" | "week" | "done" | "all";

const TABS: { id: Tab; label: string }[] = [
  { id: "todo", label: "ต้องทำตอนนี้" },
  { id: "week", label: "7 วันข้างหน้า" },
  { id: "done", label: "บันทึกแล้ว" },
  { id: "all", label: "ทั้งรอบปลูก" },
];

const STATUS_RANK = { overdue: 0, due: 1, upcoming: 2, done: 3 } as const;

interface Group {
  key: string;
  tasks: ScheduledTask[];
  first: ScheduledTask;
  worst: ScheduledTask;
  area: number;
}

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

export function TasksView({
  data,
  scopeName,
  role,
  userId,
  writablePlantIds,
  people = [],
  initialMine = false,
  plants = [],
  reportReady = false,
}: {
  data: CropTaskData;
  scopeName: string;
  role: Role;
  userId: string;
  writablePlantIds: string[];
  /** owner/admin: users that tasks can be assigned to */
  people?: AssignablePerson[];
  /** ?mine=1 (link in the assignment email) */
  initialMine?: boolean;
  /** Plants the user can write (work outside the plan) */
  plants?: { id: string; name: string }[];
  /** step-33 SQL run */
  reportReady?: boolean;
}) {
  const { today, tasks, subPlots } = data;
  const [tab, setTab] = useState<Tab>("todo");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<ScheduledTask[] | null>(null);
  const [planting, setPlanting] = useState<"plant" | "cut" | null>(null);
  const [timelineId, setTimelineId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ScheduledTask[] | null>(null);
  const [assigning, setAssigning] = useState<ScheduledTask[] | null>(null);
  /** "" = everyone, "mine", "none" = not assigned, or a user id */
  const [who, setWho] = useState(initialMine ? "mine" : "");

  const canManage = role === "owner" || role === "admin";
  const canAssign = canManage && data.assignReady && people.length > 0;
  const assignees = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of tasks) if (t.assignment) m.set(t.assignment.assigneeId, t.assignment.assigneeName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "th"));
  }, [tasks]);
  const mineCount = useMemo(
    () => tasks.filter((t) => t.assignment?.assigneeId === userId && t.status !== "done").length,
    [tasks, userId],
  );
  const whoMatch = (t: ScheduledTask) =>
    !who ||
    (who === "mine" ? t.assignment?.assigneeId === userId : who === "none" ? !t.assignment : t.assignment?.assigneeId === who);
  const writable = useMemo(() => new Set(writablePlantIds), [writablePlantIds]);
  const weekEnd = addDays(today, 7);
  const sources = useMemo(() => [...new Set(subPlots.map((s) => s.source))], [subPlots]);

  const planted = subPlots.filter((s) => s.plantingDate);
  const cuttable = planted.filter((s) => writable.has(s.plantId));
  const tracked = new Set(tasks.map((t) => t.subPlot.id));
  const notPlanted = subPlots.length - planted.length;

  const counts = useMemo(() => {
    let overdue = 0, due = 0, week = 0;
    for (const t of tasks) {
      if (t.status === "overdue") overdue++;
      else if (t.status === "due") due++;
      else if (t.status === "upcoming" && t.windowStart <= weekEnd) week++;
    }
    return { overdue, due, week };
  }, [tasks, weekEnd]);

  const inTab = (t: ScheduledTask) => {
    switch (tab) {
      case "todo":
        return t.status === "overdue" || t.status === "due";
      case "week":
        return t.status === "upcoming" && t.windowStart <= weekEnd;
      case "done":
        return t.status === "done";
      default:
        return true;
    }
  };
  const q = query.trim().toLowerCase();
  const visible = tasks.filter(
    (t) => inTab(t) && whoMatch(t) && (!source || t.subPlot.source === source) && (!q || t.subPlot.name.toLowerCase().includes(q)),
  );

  const groups: Group[] = (() => {
    const map = new Map<string, ScheduledTask[]>();
    for (const t of visible) {
      const k = `${t.template.code}|${t.dueDate}`;
      const arr = map.get(k);
      if (arr) arr.push(t);
      else map.set(k, [t]);
    }
    return [...map.entries()]
      .map(([key, list]) => {
        const worst = [...list].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status])[0];
        return { key, tasks: list, first: list[0], worst, area: list.reduce((s, t) => s + t.subPlot.areaRai, 0) };
      })
      .sort((a, b) =>
        tab === "done"
          ? b.first.dueDate.localeCompare(a.first.dueDate)
          : STATUS_RANK[a.worst.status] - STATUS_RANK[b.worst.status] ||
            a.first.dueDate.localeCompare(b.first.dueDate) ||
            a.first.template.sortOrder - b.first.template.sortOrder,
      );
  })();

  const canWriteTask = (t: ScheduledTask) => data.ready && writable.has(t.subPlot.plantId);
  const canEditLog = (t: ScheduledTask) =>
    canWriteTask(t) && (!t.log || canManage || t.log.createdBy === userId);

  function openRecord(list: ScheduledTask[]) {
    const pending = list.filter((t) => t.status !== "done" && canWriteTask(t));
    setNotice(null);
    setRecording(pending.length ? pending : list.filter(canEditLog));
  }

  const timelinePlot = subPlots.find((s) => s.id === timelineId) ?? null;
  const timelineCycle = timelinePlot ? currentCycle(timelinePlot) : null;
  const timeline = timelinePlot ? tasks.filter((t) => t.subPlot.id === timelinePlot.id) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ปฏิทินงานตามอายุพืช</h1>
          <p className="mt-1 text-sm text-slate-500">
            {scopeName} · นับวันจากวันเพาะปลูกของแปลงย่อย · วันนี้ {formatThaiShortDate(today)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/report/tasks?date=${today}`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <FileText className="size-4" aria-hidden /> รายงานประจำวัน
          </Link>
          {reportReady && writablePlantIds.length > 0 && (
            <Button type="button" variant="secondary" onClick={() => { setNotice(null); setReporting([]); }}>
              <PlusCircle className="size-4" aria-hidden /> งานนอกแผน
            </Button>
          )}
          {data.cutReady && cuttable.length > 0 && (
            <Button type="button" variant="secondary" onClick={() => { setNotice(null); setPlanting("cut"); }}>
              <Scissors className="size-4" aria-hidden /> บันทึกการตัด
            </Button>
          )}
          {canManage && (
            <Button type="button" variant={planted.length ? "secondary" : "primary"} onClick={() => { setNotice(null); setPlanting("plant"); }}>
              <Sprout className="size-4" aria-hidden /> ตั้งวันเพาะปลูก
            </Button>
          )}
        </div>
      </div>

      {!data.ready && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ยังไม่ได้รัน SQL ขั้นที่ 17 (step17-crop-tasks.sql) ใน Supabase จึงยังบันทึกงานไม่ได้ ตารางด้านล่างเป็นตัวอย่างจากแม่แบบ
        </p>
      )}

      {canManage && data.ready && !data.assignReady && (
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          ยังไม่ได้รัน SQL ขั้นที่ 32 (step32-task-assign.sql) ใน Supabase จึงยังมอบหมายงาน + ส่งอีเมลแจ้งไม่ได้
        </p>
      )}

      {mineCount > 0 && who !== "mine" && (
        <button
          type="button"
          onClick={() => setWho("mine")}
          className="flex w-full items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-left text-sm text-sky-900 hover:bg-sky-100"
        >
          <UserRound className="size-4 shrink-0" aria-hidden /> มีงานที่มอบหมายให้คุณ {mineCount} งาน (ยังไม่บันทึก) · กดเพื่อดูเฉพาะงานของฉัน
        </button>
      )}

      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CircleCheck className="size-4 shrink-0" aria-hidden /> {notice}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="เลยกำหนด" value={counts.overdue} unit="งาน" tone="rose" onClick={() => setTab("todo")} />
        <Stat label="ทำได้ตอนนี้" value={counts.due} unit="งาน" tone="amber" onClick={() => setTab("todo")} />
        <Stat label="ใน 7 วันข้างหน้า" value={counts.week} unit="งาน" tone="sky" onClick={() => setTab("week")} />
        <Stat
          label="แปลงที่กำลังติดตาม"
          value={tracked.size}
          unit="แปลง"
          tone="emerald"
          sub={notPlanted ? `ยังไม่ตั้งวันปลูก ${notPlanted} แปลง` : "ตั้งวันปลูกครบทุกแปลง"}
          onClick={canManage && notPlanted ? () => setPlanting("plant") : undefined}
        />
      </div>

      {planted.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <CalendarDays className="mx-auto size-10 text-emerald-600" aria-hidden />
          <p className="mt-3 font-medium text-slate-800">ยังไม่มีแปลงที่ตั้งวันเพาะปลูก</p>
          <p className="mt-1 text-sm text-slate-500">
            {canManage
              ? "กด “ตั้งวันเพาะปลูก” แล้วเลือกแปลงที่ปลูกวันเดียวกัน ระบบจะสร้างตารางรดน้ำ ตรวจงอก วัชพืช ใส่ปุ๋ย ให้อัตโนมัติ"
              : "ให้ผู้บริหารหรือผู้ดูแลระบบตั้งวันเพาะปลูกของแปลงก่อน"}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div role="tablist" aria-label="ช่วงงาน" className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none]">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={clsx(
                    "shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition",
                    tab === t.id ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {t.label}
                  {t.id === "todo" && counts.overdue + counts.due > 0 && (
                    <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] text-white">{counts.overdue + counts.due}</span>
                  )}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 lg:flex-nowrap">
              {(assignees.length > 0 || canAssign) && (
                <select aria-label="ผู้รับผิดชอบ" className={clsx(inputClass, "min-w-0 flex-1 lg:w-auto lg:flex-none")} value={who} onChange={(e) => setWho(e.target.value)}>
                  <option value="">ทุกผู้รับผิดชอบ</option>
                  <option value="mine">งานของฉัน</option>
                  <option value="none">ยังไม่มอบหมาย</option>
                  {assignees
                    .filter(([id]) => id !== userId)
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              )}
              {sources.length > 1 && (
                <select aria-label="Source" className={clsx(inputClass, "min-w-0 flex-1 lg:w-auto lg:flex-none")} value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">ทุก Source</option>
                  {sources.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative min-w-0 flex-1 lg:w-56 lg:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input aria-label="ค้นหาแปลง" className={clsx(inputClass, "pl-9")} placeholder="ค้นหาแปลง" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
            </div>
          </div>

          {groups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              {tab === "todo" ? "ไม่มีงานค้าง เยี่ยมมาก 🎉" : "ไม่มีงานในช่วงนี้"}
            </div>
          ) : (
            <ul className="space-y-3">
              {groups.map((g) => {
                const t = g.first;
                const pendingCount = g.tasks.filter((x) => x.status !== "done").length;
                const actionable = g.tasks.some((x) => (x.status === "done" ? canEditLog(x) : canWriteTask(x)));
                return (
                  <li key={g.key} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-start gap-3">
                      <KindIcon kind={t.template.kind} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="font-semibold text-slate-900">{t.template.name}</h3>
                          <TaskStatusBadge task={g.worst} today={today} />
                        </div>
                        <p className="mt-0.5 text-sm text-slate-500">
                          {t.cycleKind === "cut" && (
                            <span className="mr-1 inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 text-xs font-medium text-orange-700">
                              <Repeat className="size-3" aria-hidden /> รอบตัด
                            </span>
                          )}
                          วันที่ {t.template.dayOffset} {t.cycleKind === "cut" ? "หลังตัด" : "หลังปลูก"} · ครบกำหนด {formatThaiShortDate(t.dueDate)}
                          {t.windowStart !== t.windowEnd && <> · ทำได้ {windowLabel(t)}</>}
                        </p>
                        <p className="mt-0.5 text-sm text-slate-700">
                          {g.tasks.length} แปลง · {rai(g.area)} ไร่
                          {tab !== "done" && pendingCount < g.tasks.length && (
                            <span className="text-emerald-700"> · บันทึกแล้ว {g.tasks.length - pendingCount}</span>
                          )}
                        </p>
                      </div>
                      {canAssign && g.worst.status !== "done" && (
                        <Button
                          type="button"
                          variant="secondary"
                          className="shrink-0 px-3 py-2"
                          title="มอบหมายงานนี้ให้ผู้รับผิดชอบ และส่งอีเมลแจ้ง"
                          onClick={() => { setNotice(null); setAssigning(g.tasks.filter((x) => x.status !== "done")); }}
                        >
                          <UserPlus className="size-4" aria-hidden /> <span className="hidden sm:inline">มอบหมาย</span>
                        </Button>
                      )}
                      {reportReady && g.tasks.some((x) => x.status !== "done" && canWriteTask(x)) && (
                        <Button
                          type="button"
                          variant={g.tasks.some((x) => x.assignment) ? "primary" : "secondary"}
                          className="shrink-0 px-3 py-2"
                          title="รายงานผลเทียบแผน พร้อมรูปและพื้นที่บนแผนที่"
                          onClick={() => { setNotice(null); setReporting(g.tasks.filter((x) => x.status !== "done" && canWriteTask(x))); }}
                        >
                          <ClipboardCheck className="size-4" aria-hidden /> <span className="hidden sm:inline">รายงานผล</span>
                        </Button>
                      )}
                      {actionable && !(reportReady && g.worst.status !== "done" && g.tasks.some((x) => x.assignment)) && (
                        <Button
                          type="button"
                          variant={g.worst.status === "done" ? "secondary" : "primary"}
                          className="shrink-0 px-3 py-2"
                          onClick={() => openRecord(g.tasks)}
                        >
                          {g.worst.status === "done" ? "แก้ไข" : g.tasks.length > 1 ? "บันทึกทั้งกลุ่ม" : "บันทึก"}
                        </Button>
                      )}
                    </div>
                    <AssigneeLine tasks={g.tasks} userId={userId} />
                    <div className="mt-3 flex flex-wrap gap-1.5 sm:pl-[52px]">
                      {g.tasks.map((x) => {
                        const clickable = x.status === "done" ? canEditLog(x) : canWriteTask(x);
                        return (
                          <button
                            key={x.key}
                            type="button"
                            disabled={!clickable}
                            title={x.log ? logSummary(x.template.kind, x.log) : "บันทึกแปลงนี้แปลงเดียว"}
                            onClick={() => { setNotice(null); setRecording([x]); }}
                            className={clsx(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition disabled:cursor-default",
                              x.log?.skipped
                                ? "border-slate-200 bg-white text-slate-400 line-through decoration-slate-300 enabled:hover:bg-slate-50"
                                : x.status === "done"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 enabled:hover:bg-emerald-100"
                                : x.status === "overdue"
                                  ? "border-rose-200 bg-rose-50 text-rose-800 enabled:hover:bg-rose-100"
                                  : "border-slate-200 bg-slate-50 text-slate-700 enabled:hover:bg-slate-100",
                            )}
                          >
                            {x.status === "done" && <CircleCheck className="size-3.5" aria-hidden />}
                            {x.subPlot.name}
                            {x.log && <span className="font-normal text-emerald-700">· {logSummary(x.template.kind, x.log)}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="timeline-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="timeline-title" className="flex items-center gap-2 font-semibold text-slate-900">
                <ListChecks className="size-5 text-emerald-700" aria-hidden /> ไทม์ไลน์รายแปลง
              </h2>
              <select aria-label="เลือกแปลง" className={clsx(inputClass, "w-full sm:w-72")} value={timelineId} onChange={(e) => setTimelineId(e.target.value)}>
                <option value="">เลือกแปลงย่อย…</option>
                {planted.map((s) => (
                  <option key={s.id} value={s.id}>
                    {sources.length > 1 ? `${s.source} · ` : ""}
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            {timelinePlot && (
              <div className="mt-4">
                <p className="text-sm text-slate-600">
                  ปลูก {formatThaiShortDate(timelinePlot.plantingDate!)} · อายุ {daysBetween(timelinePlot.plantingDate!, today)} วัน ·{" "}
                  {timelineCycle?.kind === "cut" && (
                    <span className="text-orange-700">
                      ตัดล่าสุด {formatThaiShortDate(timelineCycle.start)} ({daysBetween(timelineCycle.start, today)} วันหลังตัด) ·{" "}
                    </span>
                  )}
                  {rai(timelinePlot.areaRai)} ไร่ ·{" "}
                  <PlotLink id={timelinePlot.id} name={timelinePlot.name}>
                    ดูรายละเอียดแปลง {timelinePlot.name}
                  </PlotLink>
                </p>
                {timeline.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    {timelineCycle?.kind === "cut"
                      ? "งานหลังตัดครบแล้ว เมื่อตัดรอบถัดไปให้กด “บันทึกการตัด”"
                      : "ครบรอบปลูกแล้ว (เกิน 150 วัน) เมื่อตัดให้กด “บันทึกการตัด” หรือถ้าปลูกใหม่ให้ตั้งวันเพาะปลูกใหม่"}
                  </p>
                ) : (
                  <ol className="mt-3 divide-y divide-slate-100">
                    {timeline.map((x) => (
                      <li key={x.key} className="flex items-center gap-3 py-2.5">
                        <KindIcon kind={x.template.kind} className="size-8 rounded-lg [&_svg]:size-4" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-800">
                            {x.template.name}{" "}
                            <span className="font-normal text-slate-500">
                              · วันที่ {x.template.dayOffset} {x.cycleKind === "cut" ? "หลังตัด" : ""}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">
                            {x.log
                              ? `ทำ ${formatThaiShortDate(x.log.doneDate)} · ${logSummary(x.template.kind, x.log)}${x.log.note ? ` · ${x.log.note}` : ""}`
                              : `ครบกำหนด ${formatThaiShortDate(x.dueDate)}${x.windowStart !== x.windowEnd ? ` (ทำได้ ${windowLabel(x)})` : ""}`}
                            {x.assignment && <span className="text-sky-700"> · ผู้รับผิดชอบ {x.assignment.assigneeName}</span>}
                          </p>
                        </div>
                        <TaskStatusBadge task={x} today={today} />
                        {(x.status === "done" ? canEditLog(x) : canWriteTask(x)) && data.ready && (
                          <button type="button" className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50" onClick={() => { setNotice(null); setRecording([x]); }}>
                            {x.log ? "แก้ไข" : "บันทึก"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {role === "owner" && data.cutReady && <CutTaskSettings templates={data.templates} onSaved={setNotice} />}

      <Modal
        open={Boolean(recording?.length)}
        onClose={() => setRecording(null)}
        title={recording?.[0]?.template.name ?? ""}
        description={recording && recording.length > 1 ? "บันทึกพร้อมกันหลายแปลง ติ๊กออกแปลงที่ยังไม่ได้ทำ" : undefined}
      >
        {recording?.length && (
          <TaskRecordForm
            key={recording.map((r) => r.key).join(",")}
            tasks={recording}
            today={today}
            canDelete={recording.length === 1 && canEditLog(recording[0])}
            onDone={(m) => {
              setRecording(null);
              setNotice(m);
            }}
          />
        )}
      </Modal>

      <Modal
        open={reporting !== null}
        onClose={() => setReporting(null)}
        title={reporting?.[0] ? `รายงานผล: ${reporting[0].template.name}` : "รายงานงานนอกแผน"}
        description={reporting?.length ? "เทียบกับแผน · วาดพื้นที่ที่ทำบนแผนที่ · แนบรูป · เพิ่มงานนอกแผนได้" : "งานที่ทำวันนี้ที่ไม่อยู่ในปฏิทินงาน"}
        size="lg"
      >
        {reporting && (
          <TaskReportForm
            key={reporting.map((r) => r.key).join(",") || "extra"}
            tasks={reporting}
            today={today}
            subPlots={subPlots.filter((s) => writable.has(s.plantId))}
            plants={plants}
            onDone={(m) => {
              setReporting(null);
              setNotice(m);
            }}
          />
        )}
      </Modal>

      <Modal
        open={Boolean(assigning?.length)}
        onClose={() => setAssigning(null)}
        title={assigning?.[0] ? `มอบหมายงาน: ${assigning[0].template.name}` : ""}
        description="เลือกผู้รับผิดชอบ ระบบจะส่งอีเมลแจ้งพร้อมรายละเอียดงานและแปลง"
      >
        {assigning?.length && (
          <TaskAssignForm
            key={assigning.map((r) => r.key).join(",")}
            tasks={assigning}
            people={people}
            onDone={(m) => {
              setAssigning(null);
              setNotice(m);
            }}
          />
        )}
      </Modal>

      <Modal
        open={planting !== null}
        onClose={() => setPlanting(null)}
        title={planting === "cut" ? "บันทึกการตัด" : "ตั้งวันเพาะปลูก"}
        description={
          planting === "cut"
            ? "เลือกแปลงที่ตัดวันเดียวกัน ปฏิทินจะเริ่มรอบใหม่จากวันตัด"
            : "เลือกแปลงที่ปลูกวันเดียวกัน ระบบจะสร้างตารางงานให้อัตโนมัติ"
        }
        size="lg"
      >
        {planting && (
          <PlantingDateForm
            key={planting}
            mode={planting}
            subPlots={planting === "cut" ? cuttable : subPlots}
            cutTaskNames={data.templates.filter((t) => t.repeatAfterCut).map((t) => t.name)}
            today={today}
            onDone={(m) => {
              setPlanting(null);
              setNotice(m);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function Stat({
  label,
  value,
  unit,
  sub,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  unit: string;
  sub?: string;
  tone: "rose" | "amber" | "sky" | "emerald";
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={clsx(
        "rounded-2xl border bg-white p-4 text-left shadow-sm transition",
        onClick && "hover:shadow-md",
        tone === "rose" && (value ? "border-rose-200" : "border-slate-200"),
        tone === "amber" && (value ? "border-amber-200" : "border-slate-200"),
        tone === "sky" && "border-slate-200",
        tone === "emerald" && "border-slate-200",
      )}
    >
      <p className="text-sm text-slate-500">{label}</p>
      <p
        className={clsx(
          "mt-1 text-2xl font-semibold",
          tone === "rose" && (value ? "text-rose-700" : "text-slate-400"),
          tone === "amber" && (value ? "text-amber-700" : "text-slate-400"),
          tone === "sky" && "text-sky-700",
          tone === "emerald" && "text-emerald-800",
        )}
      >
        {value.toLocaleString("th-TH")} <span className="text-sm font-normal text-slate-500">{unit}</span>
      </p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </Tag>
  );
}

/** "ผู้รับผิดชอบ: สมชาย (3 แปลง) ✉" under a task card. */
function AssigneeLine({ tasks, userId }: { tasks: ScheduledTask[]; userId: string }) {
  const by = new Map<string, { name: string; count: number; mailed: boolean; failed: boolean; note: string }>();
  for (const t of tasks) {
    const a = t.assignment;
    if (!a) continue;
    const g = by.get(a.assigneeId) ?? { name: a.assigneeName, count: 0, mailed: false, failed: false, note: a.note };
    g.count++;
    g.mailed ||= Boolean(a.notifiedAt);
    g.failed ||= Boolean(a.notifyError) && !a.notifiedAt;
    by.set(a.assigneeId, g);
  }
  if (!by.size) return null;
  const unassigned = tasks.filter((t) => !t.assignment).length;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs sm:pl-[52px]">
      <span className="text-slate-500">ผู้รับผิดชอบ:</span>
      {[...by.entries()].map(([id, g]) => (
        <span
          key={id}
          title={g.note || undefined}
          className={clsx(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
            id === userId ? "bg-sky-600 text-white" : "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
          )}
        >
          <UserRound className="size-3" aria-hidden />
          {id === userId ? "คุณ" : g.name}
          {tasks.length > 1 && <span className="font-normal opacity-80">({g.count} แปลง)</span>}
          {g.mailed ? (
            <Mail className="size-3 opacity-80" aria-label="ส่งอีเมลแจ้งแล้ว" />
          ) : g.failed ? (
            <MailWarning className="size-3 text-rose-500" aria-label="ส่งอีเมลไม่สำเร็จ" />
          ) : null}
        </span>
      ))}
      {unassigned > 0 && <span className="text-slate-400">ยังไม่มอบหมาย {unassigned} แปลง</span>}
    </div>
  );
}
