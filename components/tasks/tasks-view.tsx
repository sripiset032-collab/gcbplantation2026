"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { PlotLink } from "@/components/plots/plot-link";
import Link from "next/link";
import {
  CalendarDays,
  CalendarRange,
  ChevronDown,
  CircleCheck,
  ClipboardCheck,
  Clock3,
  Columns3,
  FileText,
  GanttChart,
  List,
  ListChecks,
  Mail,
  MailWarning,
  MapPin,
  Plus,
  PlusCircle,
  Receipt,
  Repeat,
  Ruler,
  Scissors,
  Search,
  Sprout,
  TriangleAlert,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import { Button, inputClass } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { KindIcon, TaskStatusBadge, windowLabel } from "@/components/tasks/task-ui";
import { TaskRecordForm } from "@/components/tasks/task-record-form";
import { PlantingDateForm } from "@/components/tasks/planting-date-form";
import { TaskAssignForm, type AssignablePerson } from "@/components/tasks/task-assign-form";
import { BulkAssignForm } from "@/components/tasks/bulk-assign-form";
import { PlantedAreaForm } from "@/components/tasks/planted-area-form";
import { CalendarMonth, GanttView, groupTasks, KanbanBoard, mondayOf, PLAN_COLOR, STATUS_RANK, WeekBoard, WeeklyProgress, type TaskGroup } from "@/components/tasks/smart-views";
import dynamic from "next/dynamic";

// Photo upload + map code loads only when someone opens the report form.
const TaskReportForm = dynamic(() => import("@/components/tasks/task-report-form").then((m) => m.TaskReportForm), {
  ssr: false,
  loading: () => <p className="py-8 text-center text-sm text-slate-500">กำลังโหลดฟอร์ม…</p>,
});

export type { AssignablePerson };
import { addDays, currentCycle, cycleWord, isCutCycle, logSummary, PLAN_TYPES, planTypeOf, type CropTaskData, type ScheduledTask, type TaskStatus, workArea } from "@/lib/crop-tasks";
import { CutTaskSettings } from "@/components/tasks/cut-task-settings";
import { TaskTemplateManager } from "@/components/tasks/task-template-manager";
import { daysBetween, formatThaiShortDate } from "@/lib/format";
import { plotGroupOf } from "@/lib/plot-links";
import type { Role } from "@/lib/types";
import { extraWho, qtyText, type DayPlanRow } from "@/lib/day-plan";

type Tab = "todo" | "overdue" | "week" | "done" | "cycle" | "all";
type View = "list" | "calendar" | "week" | "timeline" | "kanban";

const TABS: { id: Tab; label: string }[] = [
  { id: "todo", label: "ต้องทำตอนนี้" },
  { id: "overdue", label: "เลยกำหนด" },
  { id: "week", label: "7 วันข้างหน้า" },
  { id: "done", label: "บันทึกแล้ว" },
  { id: "cycle", label: "ทั้งรอบปลูก" },
  { id: "all", label: "ทั้งหมด" },
];

const VIEWS: { id: View; label: string; icon: typeof List }[] = [
  { id: "list", label: "รายการ", icon: List },
  { id: "calendar", label: "ปฏิทิน", icon: CalendarDays },
  { id: "week", label: "สัปดาห์", icon: CalendarRange },
  { id: "timeline", label: "ไทม์ไลน์", icon: GanttChart },
  { id: "kanban", label: "Kanban", icon: Columns3 },
];

const STATUS_LABEL: Record<TaskStatus, string> = { overdue: "เลยกำหนด", due: "ทำได้ตอนนี้", upcoming: "ยังไม่ถึง", done: "บันทึกแล้ว" };

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;

export function TasksView({
  data,
  scopeName,
  role,
  userId,
  writablePlantIds,
  people = [],
  initialMine = false,
  initialView = "calendar",
  dayPlans = [],
  plants = [],
  reportReady = false,
  groupCosts = {},
  drawCosts = {},
  updatedAt = "",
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
  /** step 40: month calendar first; ?mine=1 opens the list */
  initialView?: View;
  /** step 41: saved day plans around this month */
  dayPlans?: DayPlanRow[];
  /** Plants the user can write (work outside the plan) */
  plants?: { id: string; name: string }[];
  /** step-33 SQL run */
  reportReady?: boolean;
  /** step 35: bills linked to report activities (group id → baht) */
  groupCosts?: Record<string, number>;
  /** step 35: fuel drawn from stock ("subPlotId|date" → baht) */
  drawCosts?: Record<string, number>;
  /** "17:42" Bangkok time the data was loaded */
  updatedAt?: string;
}) {
  const { today, tasks, subPlots } = data;
  const [tab, setTab] = useState<Tab>("todo");
  const [view, setView] = useState<View>(initialView);
  const [source, setSource] = useState("");
  const [zone, setZone] = useState("");
  const [statusF, setStatusF] = useState<"" | TaskStatus>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<ScheduledTask[] | null>(null);
  const [planting, setPlanting] = useState<"plant" | "cut" | "plan" | null>(null);
  const [planType, setPlanType] = useState("");
  const [timelineId, setTimelineId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ScheduledTask[] | null>(null);
  const [assigning, setAssigning] = useState<ScheduledTask[] | null>(null);
  const [bulkAssign, setBulkAssign] = useState<ScheduledTask[] | null>(null);
  const [plantedOpen, setPlantedOpen] = useState(false);
  /** step 40b: day clicked in the month calendar */
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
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
  const zones = useMemo(
    () => [...new Set(subPlots.filter((s) => !source || s.source === source).map((s) => plotGroupOf(s.name)).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th", { numeric: true })),
    [subPlots, source],
  );

  const planted = subPlots.filter((s) => s.plantingDate);
  const followed = subPlots.filter((s) => s.plantingDate || s.planDate);
  const unplanted = subPlots.filter((s) => !s.plantingDate && writable.has(s.plantId));
  const cuttable = planted.filter((s) => writable.has(s.plantId));
  const notPlanted = subPlots.length - planted.length;

  const inTab = (t: ScheduledTask) => {
    switch (tab) {
      case "todo":
        return t.status === "overdue" || t.status === "due";
      case "overdue":
        return t.status === "overdue";
      case "week":
        return t.status === "upcoming" && t.windowStart <= weekEnd;
      case "done":
        return t.status === "done";
      case "cycle":
        return t.status !== "done";
      default:
        return true;
    }
  };
  const q = query.trim().toLowerCase();
  // Every filter except the tab (calendar / week / kanban views show all statuses)
  const filtered = tasks.filter(
    (t) =>
      whoMatch(t) &&
      (!planType || planTypeOf(t.template.kind) === planType) &&
      (!source || t.subPlot.source === source) &&
      (!zone || plotGroupOf(t.subPlot.name) === zone) &&
      (!statusF || t.status === statusF) &&
      (!from || t.dueDate >= from) &&
      (!to || t.dueDate <= to) &&
      (!q || t.subPlot.name.toLowerCase().includes(q) || t.template.name.toLowerCase().includes(q)),
  );
  const visible = filtered.filter(inTab);
  const filterCount = [who, planType, source, zone, statusF, from, to, q].filter(Boolean).length;
  function clearFilters() {
    setWho("");
    setPlanType("");
    setSource("");
    setZone("");
    setStatusF("");
    setFrom("");
    setTo("");
    setQuery("");
  }

  // Header numbers follow the person / Source / zone filters (not the tab)
  const scoped = tasks.filter((t) => whoMatch(t) && (!source || t.subPlot.source === source) && (!zone || plotGroupOf(t.subPlot.name) === zone));
  const kpi = useMemo(() => {
    const pick = (f: (t: ScheduledTask) => boolean) => {
      const list = scoped.filter(f);
      return { n: list.length, plots: new Set(list.map((t) => t.subPlot.id)).size, area: list.reduce((s, t) => s + workArea(t.subPlot), 0) };
    };
    return {
      overdue: pick((t) => t.status === "overdue"),
      due: pick((t) => t.status === "due"),
      week: pick((t) => t.status === "upcoming" && t.windowStart <= weekEnd),
      tracked: new Set(scoped.map((t) => t.subPlot.id)).size,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, who, source, zone, weekEnd]);
  const tabCount: Partial<Record<Tab, number>> = {
    todo: filtered.filter((t) => t.status === "overdue" || t.status === "due").length,
    overdue: filtered.filter((t) => t.status === "overdue").length,
    week: filtered.filter((t) => t.status === "upcoming" && t.windowStart <= weekEnd).length,
  };

  const groups: TaskGroup[] = groupTasks(visible).sort((a, b) =>
    tab === "done"
      ? b.first.dueDate.localeCompare(a.first.dueDate)
      : STATUS_RANK[a.worst.status] - STATUS_RANK[b.worst.status] ||
        Number(Boolean(a.tasks.some((t) => t.assignment))) - Number(Boolean(b.tasks.some((t) => t.assignment))) ||
        a.first.dueDate.localeCompare(b.first.dueDate) ||
        a.first.template.sortOrder - b.first.template.sortOrder,
  );
  const plotCount = new Set(visible.map((t) => t.subPlot.id)).size;

  const canWriteTask = (t: ScheduledTask) => data.ready && writable.has(t.subPlot.plantId);
  const canEditLog = (t: ScheduledTask) =>
    canWriteTask(t) && (!t.log || canManage || t.log.createdBy === userId);

  function openRecord(list: ScheduledTask[]) {
    const pending = list.filter((t) => t.status !== "done" && canWriteTask(t));
    setNotice(null);
    setRecording(pending.length ? pending : list.filter(canEditLog));
  }

  /** Cost of a card: bills linked to its reports' activities (each once) + fuel drawn on the report day. */
  function costOf(list: ScheduledTask[]): number | null {
    let sum = 0;
    let any = false;
    for (const g of new Set(list.map((t) => t.report?.activityGroupId).filter(Boolean) as string[]))
      if (groupCosts[g] !== undefined) { sum += groupCosts[g]; any = true; }
    for (const t of list) {
      const k = t.report ? `${t.subPlot.id}|${t.report.date}` : "";
      if (k && drawCosts[k] !== undefined) { sum += drawCosts[k]; any = true; }
    }
    return any ? sum : null;
  }
  const weekStart = mondayOf(today);
  const weekCost = costOf(filtered.filter((t) => t.report && t.report.date >= weekStart && t.report.date <= addDays(weekStart, 6)));

  // Plan-type cards: open work (late + doable now + next 7 days) per type, after the source/person filters
  const typeCounts = useMemo(() => {
    const m = new Map<string, { open: number; late: number; area: number }>();
    for (const t of tasks) {
      if (t.status === "done" || (t.status === "upcoming" && t.windowStart > weekEnd)) continue;
      if (source && t.subPlot.source !== source) continue;
      if (zone && plotGroupOf(t.subPlot.name) !== zone) continue;
      const id = planTypeOf(t.template.kind);
      const c = m.get(id) ?? { open: 0, late: 0, area: 0 };
      c.open++;
      c.area += workArea(t.subPlot);
      if (t.status === "overdue") c.late++;
      m.set(id, c);
    }
    return m;
  }, [tasks, weekEnd, source, zone]);
  const shownTypes = PLAN_TYPES.filter((p) => p.id !== "other" || typeCounts.has("other"));

  // Bulk selection (list view)
  const selGroups = groups.filter((g) => selected.has(g.key));
  const selPending = selGroups.flatMap((g) => g.tasks.filter((t) => t.status !== "done"));
  const selSameTemplate = new Set(selGroups.map((g) => g.first.template.code)).size === 1;
  const toggleSel = (k: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const toggleExp = (k: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  /** From calendar / week / timeline / kanban: show that card in the list, opened. */
  function openGroup(g: TaskGroup) {
    setView("list");
    setTab(g.worst.status === "done" ? "done" : g.worst.status === "upcoming" ? (g.first.windowStart <= weekEnd ? "week" : "cycle") : "todo");
    setExpanded((s) => new Set(s).add(g.key));
    setTimeout(() => document.getElementById(`task-${g.key}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }

  const timelinePlot = subPlots.find((s) => s.id === timelineId) ?? null;
  const timelineCycle = timelinePlot ? currentCycle(timelinePlot) : null;
  const timeline = timelinePlot ? tasks.filter((t) => t.subPlot.id === timelinePlot.id) : [];

  // Priority order among open cards (shown as "ลำดับ n")
  let rank = 0;

  return (
    <div className="space-y-5" data-wide-page>
      <header
        className="relative overflow-hidden rounded-2xl border border-emerald-900/5 bg-[#EEF6F0] shadow-sm"
        style={{
          backgroundImage: "linear-gradient(90deg, #EEF6F0 0%, #EEF6F0 46%, rgba(238,246,240,0) 66%), url(/tasks/header.webp)",
          backgroundSize: "auto, auto 100%",
          backgroundPosition: "0 0, right center",
          backgroundRepeat: "no-repeat",
        }}
      >
        <div className="flex min-h-[132px] items-center gap-4 p-5 sm:min-h-[150px] sm:px-7">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-[#166534] shadow-sm sm:size-16">
            <CalendarDays className="size-8 sm:size-9" strokeWidth={1.8} aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-[#166534] sm:text-3xl">ปฏิทินงานตามอายุพืช</h1>
            <p className="mt-1 text-sm text-[#1E293B] sm:text-base">Plantation Smart Calendar – วางแผน ติดตาม และควบคุมกิจกรรมภาคสนาม</p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              {scopeName} · วันนี้ {formatThaiShortDate(today)}
              {updatedAt && <> · อัปเดตล่าสุด {updatedAt} น.</>}
            </p>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap justify-end gap-2">
        <Link
          href={`/report/tasks?date=${today}`}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <FileText className="size-4 text-[#166534]" aria-hidden /> รายงานประจำวัน
        </Link>
        <Link
          href="/tasks/week"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <CalendarRange className="size-4 text-[#166534]" aria-hidden /> แผนสัปดาห์ / ตอบกลับ
        </Link>
        {reportReady && writablePlantIds.length > 0 && (
          <Button type="button" variant="secondary" className="rounded-xl" onClick={() => { setNotice(null); setReporting([]); }}>
            <PlusCircle className="size-4" aria-hidden /> งานนอกแผน
          </Button>
        )}
        {data.cutReady && cuttable.length > 0 && (
          <Button type="button" variant="secondary" className="rounded-xl" onClick={() => { setNotice(null); setPlanting("cut"); }}>
            <Scissors className="size-4" aria-hidden /> บันทึกการตัด
          </Button>
        )}
        {canManage && data.planTypesReady && unplanted.length > 0 && (
          <Button type="button" variant="secondary" className="rounded-xl" onClick={() => { setNotice(null); setPlanting("plan"); }}>
            <CalendarDays className="size-4" aria-hidden /> แผนปลูกใหม่
          </Button>
        )}
        {canManage && (
          <Button type="button" variant="secondary" className="rounded-xl" onClick={() => { setNotice(null); setPlanting("plant"); }}>
            <Sprout className="size-4" aria-hidden /> ตั้งวันเพาะปลูก
          </Button>
        )}
        {canManage && data.plantedReady && (
          <Button type="button" variant="secondary" className="rounded-xl" onClick={() => { setNotice(null); setPlantedOpen(true); }}>
            <Ruler className="size-4" aria-hidden /> พื้นที่ปลูกจริง
          </Button>
        )}
        <Link
          href="/activities?tab=list"
          className="inline-flex items-center gap-2 rounded-xl bg-[#166534] px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#14532d]"
        >
          <Plus className="size-4" aria-hidden /> เพิ่มกิจกรรม
        </Link>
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

      {canManage && data.ready && data.plantedReady === false && (
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          ยังไม่ได้รัน SQL ขั้นที่ 36 (step36-planted-week-plan.sql) จึงยังใส่พื้นที่ปลูกจริงและส่งแผนสัปดาห์ไม่ได้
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
        <Kpi label="เลยกำหนด" v={kpi.overdue} unit="งาน" tone="overdue" icon={TriangleAlert} onClick={() => { setView("list"); setTab("overdue"); }} />
        <Kpi label="ทำได้ตอนนี้" v={kpi.due} unit="งาน" tone="due" icon={Clock3} onClick={() => { setView("list"); setTab("todo"); }} />
        <Kpi label="ใน 7 วันข้างหน้า" v={kpi.week} unit="งาน" tone="soon" icon={CalendarRange} onClick={() => { setView("list"); setTab("week"); }} />
        <Kpi
          label="แปลงที่กำลังติดตาม"
          v={{ n: kpi.tracked, plots: 0, area: 0 }}
          unit="แปลง"
          tone="done"
          icon={MapPin}
          sub={notPlanted ? `ยังไม่ตั้งวันปลูก ${notPlanted} แปลง` : "ตั้งวันปลูกครบทุกแปลง"}
          onClick={canManage && notPlanted ? () => setPlanting("plant") : undefined}
        />
      </div>

      {data.planTypesReady && followed.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" role="group" aria-label="ประเภทแผน">
          {shownTypes.map((p) => {
            const c = typeCounts.get(p.id);
            const on = planType === p.id;
            const col = PLAN_COLOR[p.id] ?? PLAN_COLOR.other;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => setPlanType(on ? "" : p.id)}
                className={clsx(
                  "flex items-center gap-3 rounded-2xl border bg-white p-3 text-left shadow-sm transition hover:shadow-md",
                  on ? "ring-2" : "border-slate-200",
                )}
                style={on ? { borderColor: col.bar, ["--tw-ring-color" as string]: col.soft } : undefined}
              >
                <KindIcon kind={p.kinds[0]} className="size-11 rounded-xl [&_svg]:size-5" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-slate-800">{p.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {c ? (
                      <>
                        {c.open} งาน{c.late ? <span className="font-medium text-[#DC2626]"> · เลย {c.late}</span> : null} · {rai(c.area)} ไร่
                      </>
                    ) : p.id === "planting" ? (
                      `${unplanted.length} แปลงยังไม่ปลูก`
                    ) : (
                      "ไม่มีงานค้าง"
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {followed.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <CalendarDays className="mx-auto size-10 text-emerald-600" aria-hidden />
          <p className="mt-3 font-medium text-slate-800">ยังไม่มีแปลงที่ตั้งวันเพาะปลูก</p>
          <p className="mt-1 text-sm text-slate-500">
            {canManage
              ? "กด “ตั้งวันเพาะปลูก” แล้วเลือกแปลงที่ปลูกวันเดียวกัน (แปลงเก่าเลือกแค่เดือนได้) ระบบจะสร้างตารางรดน้ำ ตรวจงอก วัชพืช ใส่ปุ๋ย ให้อัตโนมัติ"
              : "ให้ผู้บริหารหรือผู้ดูแลระบบตั้งวันเพาะปลูกของแปลงก่อน"}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
            <div role="tablist" aria-label="มุมมอง" className="flex shrink-0 items-center gap-0.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm [scrollbar-width:none]">
              <Link href="/tasks/today" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-[#166534] hover:bg-emerald-50">
                <ListChecks className="size-4" aria-hidden /> งานวันนี้
              </Link>
              {VIEWS.filter((v) => v.id === "calendar" || v.id === view).map((v) => (
                <button
                  key={v.id}
                  role="tab"
                  type="button"
                  aria-selected={view === v.id}
                  onClick={() => setView(v.id)}
                  className={clsx(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition",
                    view === v.id ? "bg-[#166534] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                  )}
                >
                  <v.icon className="size-4" aria-hidden /> {v.label}
                </button>
              ))}
              <select
                aria-label="มุมมองอื่น"
                value=""
                onChange={(e) => e.target.value && setView(e.target.value as View)}
                className="ml-1 shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-600"
              >
                <option value="">มุมมองอื่น ▾</option>
                {VIEWS.filter((v) => v.id !== "calendar").map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            {(view === "list" || view === "timeline") && (
              <div role="tablist" aria-label="ช่วงงาน" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    type="button"
                    aria-selected={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className={clsx(
                      "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition",
                      tab === t.id ? "border-[#22C55E] bg-[#DCFCE7] text-[#166534]" : "border-slate-200 bg-white text-slate-600 hover:text-slate-900",
                    )}
                  >
                    {t.label}
                    {tabCount[t.id] ? (
                      <span className={clsx("ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] text-white", t.id === "week" ? "bg-[#2563EB]" : "bg-[#DC2626]")}>{tabCount[t.id]}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
            {sources.length > 1 && (
              <select aria-label="Source" className={clsx(inputClass, "min-w-0 flex-1 sm:w-auto sm:flex-none")} value={source} onChange={(e) => { setSource(e.target.value); setZone(""); }}>
                <option value="">ทุก Source</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            {zones.length > 1 && (
              <select aria-label="โซน / แปลงหลัก" className={clsx(inputClass, "min-w-0 flex-1 sm:w-auto sm:flex-none")} value={zone} onChange={(e) => setZone(e.target.value)}>
                <option value="">ทุกโซน</option>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    โซน {z}
                  </option>
                ))}
              </select>
            )}
            {(assignees.length > 0 || canAssign) && (
              <select aria-label="ผู้รับผิดชอบ" className={clsx(inputClass, "min-w-0 flex-1 sm:w-auto sm:flex-none")} value={who} onChange={(e) => setWho(e.target.value)}>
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
            <select aria-label="สถานะ" className={clsx(inputClass, "min-w-0 flex-1 sm:w-auto sm:flex-none")} value={statusF} onChange={(e) => setStatusF(e.target.value as "" | TaskStatus)}>
              <option value="">ทุกสถานะ</option>
              {(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <span className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
              <input type="date" aria-label="ครบกำหนดตั้งแต่" className={clsx(inputClass, "min-w-0 flex-1 sm:w-36 sm:flex-none")} value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-slate-400">–</span>
              <input type="date" aria-label="ครบกำหนดถึง" className={clsx(inputClass, "min-w-0 flex-1 sm:w-36 sm:flex-none")} value={to} onChange={(e) => setTo(e.target.value)} />
            </span>
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input aria-label="ค้นหาแปลงหรืองาน" className={clsx(inputClass, "pl-9")} placeholder="ค้นหาแปลง / งาน" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {filterCount > 0 && (
              <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-[#166534] hover:bg-emerald-50">
                <X className="size-4" aria-hidden /> ล้างตัวกรอง ({filterCount})
              </button>
            )}
            <span className="ml-auto text-sm text-[#64748B]" aria-live="polite">
              พบ <b className="text-slate-800">{view === "list" || view === "timeline" ? visible.length : filtered.length}</b> งาน ·{" "}
              {view === "list" || view === "timeline" ? plotCount : new Set(filtered.map((t) => t.subPlot.id)).size} แปลง
            </span>
          </div>

          {view === "calendar" && (
            <CalendarMonth
              tasks={filtered}
              today={today}
              onOpen={openGroup}
              dayPlans={dayPlans.map((p) => ({ date: p.date, count: p.planned.length + p.extras.length, extras: p.extras.map((x) => x.task_name) }))}
              onPickDay={(d) => {
                setNotice(null);
                setDayPick(d);
              }}
            />
          )}
          {view === "week" && <WeekBoard tasks={filtered} today={today} onOpen={openGroup} />}
          {view === "timeline" && <GanttView groups={groups} today={today} onOpen={openGroup} />}
          {view === "kanban" && <KanbanBoard tasks={filtered} today={today} onOpen={openGroup} />}

          {view === "list" && selGroups.length > 0 && (
            <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-[#F0FDF4] px-4 py-2.5 text-sm shadow-lg lg:static lg:shadow-sm">
              <span className="font-medium text-emerald-900">
                เลือก {selGroups.length} งาน ({selPending.length} แปลงที่ยังไม่บันทึก)
              </span>
              {canAssign && selPending.length > 0 && (
                <Button type="button" variant="secondary" className="px-3 py-1.5" onClick={() => { setNotice(null); setBulkAssign(selPending); }}>
                  <UserPlus className="size-4" aria-hidden /> มอบหมายทั้งหมด
                </Button>
              )}
              {selSameTemplate && reportReady && selPending.some(canWriteTask) && (
                <Button type="button" variant="secondary" className="px-3 py-1.5" onClick={() => { setNotice(null); setReporting(selPending.filter(canWriteTask)); }}>
                  <ClipboardCheck className="size-4" aria-hidden /> รายงานผลทั้งหมด
                </Button>
              )}
              {selSameTemplate && selPending.some(canWriteTask) && (
                <Button type="button" variant="secondary" className="px-3 py-1.5" onClick={() => openRecord(selPending)}>
                  บันทึกทั้งหมด
                </Button>
              )}
              {!selSameTemplate && <span className="text-xs text-slate-500">รายงานผล/บันทึกพร้อมกันได้เมื่อเลือกงานชนิดเดียวกัน</span>}
              <button type="button" className="ml-auto text-sm text-slate-500 hover:text-slate-800" onClick={() => setSelected(new Set())}>
                ยกเลิกเลือก
              </button>
            </div>
          )}

          {view === "list" &&
            (groups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                {filterCount ? "ไม่พบงานตามตัวกรอง" : tab === "todo" ? "ไม่มีงานค้าง เยี่ยมมาก 🎉" : "ไม่มีงานในช่วงนี้"}
              </div>
            ) : (
              <ul className="space-y-2.5">
                {groups.map((g) => {
                  const t = g.first;
                  const open = g.worst.status !== "done";
                  const pendingCount = g.tasks.filter((x) => x.status !== "done").length;
                  const actionable = g.tasks.some((x) => (x.status === "done" ? canEditLog(x) : canWriteTask(x)));
                  const isOpen = expanded.has(g.key);
                  const assigned = g.tasks.some((x) => x.assignment);
                  const pct = g.area ? Math.round((g.doneArea / g.area) * 100) : null;
                  const cost = costOf(g.tasks);
                  const ageDays = daysBetween(t.cycleStart, today);
                  const why = !open
                    ? null
                    : g.worst.status === "overdue"
                      ? assigned
                        ? `เลยกำหนดแล้ว · รอ ${g.tasks.find((x) => x.assignment)!.assignment!.assigneeName} รายงานผล`
                        : "เลยกำหนดแล้ว · ยังไม่มีผู้รับผิดชอบ"
                      : g.worst.status === "due"
                        ? g.worst.windowEnd === today
                          ? "วันนี้วันสุดท้ายที่ทำได้"
                          : t.dueDate === today
                            ? "ครบกำหนดวันนี้"
                            : !assigned
                              ? "อยู่ในช่วงทำได้ ยังไม่มอบหมาย"
                              : null
                        : null;
                  if (open && g.worst.status !== "upcoming") rank++;
                  return (
                    <li key={g.key} id={`task-${g.key}`} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <div className="flex flex-wrap items-start gap-3 p-3.5 sm:flex-nowrap sm:items-center sm:p-4">
                        {open && (canAssign || reportReady || actionable) ? (
                          <input
                            type="checkbox"
                            aria-label={`เลือก ${t.template.name}`}
                            className="mt-3 size-4 shrink-0 accent-[#166534] sm:mt-0"
                            checked={selected.has(g.key)}
                            onChange={() => toggleSel(g.key)}
                          />
                        ) : (
                          <span className="hidden w-4 shrink-0 sm:block" />
                        )}
                        <KindIcon kind={t.template.kind} className="size-11 rounded-xl" />
                        <div className="min-w-0 flex-1 basis-[calc(100%-5rem)] sm:basis-auto">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <h3 className="font-semibold text-slate-900">{t.template.name}</h3>
                            <TaskStatusBadge task={g.worst} today={today} />
                            {isCutCycle(t.cycleKind) && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 text-xs font-medium text-orange-700">
                                <Repeat className="size-3" aria-hidden /> รอบตัด
                              </span>
                            )}
                          </div>
                          {why && (
                            <p className={clsx("mt-0.5 text-xs font-medium", g.worst.status === "overdue" ? "text-[#DC2626]" : "text-[#D97706]")}>
                              ลำดับ {rank} · {why}
                            </p>
                          )}
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            <MapPin className="mr-0.5 inline size-3 -translate-y-px" aria-hidden />
                            {[...new Set(g.tasks.map((x) => x.subPlot.source))].join(", ")} ·{" "}
                            {t.cycleKind === "new" ? "แผนปลูก" : `อายุ ${t.subPlot.plantingApprox ? "~" : ""}${ageDays} วัน${isCutCycle(t.cycleKind) ? "หลังตัด" : ""}`} · วันที่{" "}
                            {t.template.dayOffset} {cycleWord(t.cycleKind)} · ครบกำหนด {formatThaiShortDate(t.dueDate)}
                            {t.windowStart !== t.windowEnd && <> · ทำได้ {windowLabel(t)}</>}
                          </p>
                          {t.template.kind === "cut" && g.tasks.some((x) => x.subPlot.cutProgress) && (
                            <p className="mt-0.5 text-xs font-medium text-orange-700">
                              <Scissors className="mr-0.5 inline size-3 -translate-y-px" aria-hidden />
                              ตัดรอบนี้แล้ว{" "}
                              {g.tasks
                                .filter((x) => x.subPlot.cutProgress)
                                .map((x) => `${x.subPlot.name} ${rai(x.subPlot.cutProgress!.rai)}/${rai(x.subPlot.cutProgress!.target)} ไร่`)
                                .join(" · ")}{" "}
                              · ยังไม่ครบ ปฏิทินยังนับจากรอบที่ตัดครบล่าสุด
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {g.tasks.slice(0, isOpen ? g.tasks.length : 8).map((x) => (
                              <span
                                key={x.key}
                                className={clsx(
                                  "inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                  x.log?.skipped
                                    ? "border-slate-200 text-slate-400 line-through"
                                    : x.status === "done"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                      : x.status === "overdue"
                                        ? "border-rose-200 bg-rose-50 text-rose-800"
                                        : "border-slate-200 bg-slate-50 text-slate-700",
                                )}
                              >
                                {x.status === "done" && !x.log?.skipped && <CircleCheck className="size-3" aria-hidden />}
                                {x.subPlot.name}
                              </span>
                            ))}
                            {!isOpen && g.tasks.length > 8 && <span className="px-1 text-[11px] text-slate-500">+{g.tasks.length - 8} แปลง</span>}
                          </div>
                        </div>
                        <div className="w-full shrink-0 sm:w-36">
                          <p className="flex justify-between text-[11px] text-[#64748B]">
                            <span>
                              {rai(g.doneArea)} / {rai(g.area)} ไร่
                            </span>
                            <span>{pct === null ? "N/A" : `${pct}%`}</span>
                          </p>
                          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                            <div className="h-1.5 rounded-full bg-[#22C55E]" style={{ width: `${pct ?? 0}%` }} />
                          </div>
                          <p className="mt-1 text-[11px] text-[#64748B]">
                            {g.tasks.length} แปลง
                            {tab !== "done" && pendingCount < g.tasks.length && <span className="text-emerald-700"> · บันทึกแล้ว {g.tasks.length - pendingCount}</span>}
                            {cost !== null && (
                              <span className="block text-slate-700">
                                <Receipt className="mr-0.5 inline size-3 -translate-y-px" aria-hidden />
                                ต้นทุน {baht(cost)}
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex w-full shrink-0 flex-wrap justify-end gap-1.5 sm:w-auto sm:flex-nowrap">
                          {canAssign && open && (
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-3 py-2"
                              title="มอบหมายงานนี้ให้ผู้รับผิดชอบ และส่งอีเมลแจ้ง"
                              onClick={() => { setNotice(null); setAssigning(g.tasks.filter((x) => x.status !== "done")); }}
                            >
                              <UserPlus className="size-4" aria-hidden /> <span className="hidden lg:inline">มอบหมาย</span>
                            </Button>
                          )}
                          <Button type="button" variant="secondary" className="px-3 py-2" aria-expanded={isOpen} onClick={() => toggleExp(g.key)}>
                            รายละเอียด <ChevronDown className={clsx("size-4 transition", isOpen && "rotate-180")} aria-hidden />
                          </Button>
                          {reportReady && g.tasks.some((x) => x.status !== "done" && canWriteTask(x)) && (
                            <Button
                              type="button"
                              className="px-3 py-2"
                              title="รายงานผลเทียบแผน พร้อมรูป พื้นที่บนแผนที่ และต้นทุน"
                              onClick={() => { setNotice(null); setReporting(g.tasks.filter((x) => x.status !== "done" && canWriteTask(x))); }}
                            >
                              <ClipboardCheck className="size-4" aria-hidden /> รายงานผล
                            </Button>
                          )}
                          {actionable && !(reportReady && open) && (
                            <Button type="button" variant={open ? "primary" : "secondary"} className="px-3 py-2" onClick={() => openRecord(g.tasks)}>
                              {open ? (g.tasks.length > 1 ? "บันทึกทั้งกลุ่ม" : "บันทึก") : "แก้ไข"}
                            </Button>
                          )}
                        </div>
                      </div>
                      {(isOpen || assigned || g.tasks.some((x) => x.report)) && (
                        <div className={clsx("border-t border-slate-100 px-3.5 pb-3 sm:px-4 sm:pl-[88px]", !isOpen && "pt-0")}>
                          <AssigneeLine tasks={g.tasks} userId={userId} />
                          <ResultLinks tasks={g.tasks} />
                          {isOpen && (
                            <>
                              <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-slate-50/70 px-3 text-xs">
                                {g.tasks.map((x) => {
                                  const clickable = x.status === "done" ? canEditLog(x) : canWriteTask(x);
                                  return (
                                    <li key={x.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                                      <PlotLink id={x.subPlot.id} name={x.subPlot.name} className="w-28 shrink-0 font-medium text-slate-800">
                                        {x.subPlot.name}
                                      </PlotLink>
                                      <span className="text-slate-500">{rai(workArea(x.subPlot))} ไร่</span>
                                      <span className="min-w-0 flex-1 text-slate-600">
                                        {x.log
                                          ? `${x.log.skipped ? "ข้าม" : "ทำ"} ${formatThaiShortDate(x.log.doneDate)} · ${logSummary(x.template.kind, x.log)}${x.log.creatorName ? ` · ${x.log.creatorName}` : ""}${x.log.note ? ` · ${x.log.note}` : ""}`
                                          : x.status === "overdue"
                                            ? `ยังไม่ทำ · เลยกำหนด ${daysBetween(x.windowEnd, today)} วัน`
                                            : "ยังไม่บันทึก"}
                                        {x.assignment && <span className="text-sky-700"> · {x.assignment.assigneeName}</span>}
                                      </span>
                                      {clickable && (
                                        <button type="button" className="rounded-lg px-2 py-1 font-medium text-emerald-700 hover:bg-white" onClick={() => { setNotice(null); setRecording([x]); }}>
                                          {x.log ? "แก้ไข" : "บันทึกแปลงนี้"}
                                        </button>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                              {actionable && reportReady && open && (
                                <div className="mt-2 flex justify-end">
                                  <button type="button" className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100" onClick={() => openRecord(g.tasks)}>
                                    บันทึกแบบย่อ (ไม่ทำรายงาน) {g.tasks.length > 1 ? "ทั้งกลุ่ม" : ""}
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ))}

          <AreaFollowUps subPlots={subPlots} canEdit={canManage && Boolean(data.plantedReady)} onEdit={() => setPlantedOpen(true)} />

          <div className="grid gap-4 xl:grid-cols-[1fr_1.1fr]">
            <WeeklyProgress tasks={filtered} today={today} costThisWeek={weekCost} />
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="timeline-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="timeline-title" className="flex items-center gap-2 font-semibold text-slate-900">
                <ListChecks className="size-5 text-emerald-700" aria-hidden /> ไทม์ไลน์รายแปลง
              </h2>
              <select aria-label="เลือกแปลง" className={clsx(inputClass, "w-full sm:w-72")} value={timelineId} onChange={(e) => setTimelineId(e.target.value)}>
                <option value="">เลือกแปลงย่อย…</option>
                {followed.map((s) => (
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
                  {timelinePlot.plantingDate ? (
                    <>
                      ปลูก {timelinePlot.plantingApprox ? "ประมาณ " : ""}
                      {formatThaiShortDate(timelinePlot.plantingDate)} · อายุ {timelinePlot.plantingApprox ? "~" : ""}
                      {daysBetween(timelinePlot.plantingDate, today)} วัน ·{" "}
                    </>
                  ) : (
                    <span className="text-green-700">แผนปลูกใหม่ {formatThaiShortDate(timelinePlot.planDate!)} (ยังไม่ปลูก) · </span>
                  )}
                  {timelineCycle?.kind === "cut" && (
                    <span className="text-orange-700">
                      ตัดล่าสุด {formatThaiShortDate(timelineCycle.start)} ({daysBetween(timelineCycle.start, today)} วันหลังตัด) ·{" "}
                    </span>
                  )}
                  {rai(timelinePlot.areaRai)} ไร่
                  {timelinePlot.plantedRai !== null && timelinePlot.plantedRai !== undefined && timelinePlot.plantedRai < timelinePlot.areaRai && (
                    <span className="text-[#D97706]"> (ปลูกจริง {rai(timelinePlot.plantedRai)} ไร่)</span>
                  )}
                  {timelinePlot.cutProgress && (
                    <span className="text-orange-700">
                      {" "}
                      · ตัดรอบนี้แล้ว {rai(timelinePlot.cutProgress.rai)}/{rai(timelinePlot.cutProgress.target)} ไร่
                    </span>
                  )}{" "}
                  ·{" "}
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
                              · วันที่ {x.template.dayOffset} {isCutCycle(x.cycleKind) ? cycleWord(x.cycleKind) : ""}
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
          </div>
        </>
      )}

      {role === "owner" && data.planTypesReady ? (
        <TaskTemplateManager templates={data.allTemplates} onSaved={setNotice} />
      ) : (
        role === "owner" && data.cutReady && <CutTaskSettings templates={data.templates} onSaved={setNotice} />
      )}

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
        open={dayPick !== null}
        onClose={() => setDayPick(null)}
        title={dayPick ? `งานวันที่ ${formatThaiShortDate(dayPick)}` : ""}
        description="งานที่ทำได้ในวันนั้น (รวมงานที่มีช่วงทำหลายวัน) · มอบหมายแล้วคนรับงานได้อีเมลทันที"
        size="lg"
      >
        {dayPick && (
          <DayPanel
            day={dayPick}
            plan={dayPlans.find((p) => p.date === dayPick) ?? null}
            today={today}
            tasks={filtered.filter((t) => t.windowStart <= dayPick && (t.windowEnd >= dayPick || (t.status === "overdue" && dayPick === today)))}
            plotsTotal={subPlots.length}
            plotsWithDates={followed.length}
            canManage={canManage}
            canAssign={canAssign}
            canReport={reportReady}
            onAssign={(list) => {
              setDayPick(null);
              setNotice(null);
              if (list.length === 1 || new Set(list.map((t) => t.template.code)).size === 1) setAssigning(list);
              else setBulkAssign(list);
            }}
            onReport={(list) => {
              setDayPick(null);
              setReporting(list);
            }}
            onSetDates={(kind) => {
              setDayPick(null);
              setPlanting(kind);
            }}
          />
        )}
      </Modal>

      <Modal open={plantedOpen} onClose={() => setPlantedOpen(false)} title="พื้นที่ปลูกจริง" description="ใส่ไร่ที่ปลูกจริงของแต่ละแปลง เพื่อรู้ว่าเหลือปลูกเพิ่มเท่าไร และใช้เป็นเป้าการตัดให้ครบรอบ" size="lg">
        {plantedOpen && (
          <PlantedAreaForm
            subPlots={subPlots.filter((s) => s.plantingDate || s.planDate)}
            onDone={(m) => {
              setPlantedOpen(false);
              setNotice(m);
            }}
          />
        )}
      </Modal>

      <Modal
        open={Boolean(bulkAssign?.length)}
        onClose={() => setBulkAssign(null)}
        title="มอบหมายหลายงาน"
        description="เลือกผู้รับผิดชอบครั้งเดียว ระบบมอบหมายทุกงานที่เลือก และส่งอีเมลแจ้งแยกตามงาน"
      >
        {bulkAssign?.length && (
          <BulkAssignForm
            key={bulkAssign.map((r) => r.key).join(",")}
            tasks={bulkAssign}
            people={people}
            onDone={(m) => {
              setBulkAssign(null);
              setSelected(new Set());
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
        title={planting === "cut" ? "บันทึกการตัด" : planting === "plan" ? "แผนปลูกใหม่" : "ตั้งวันเพาะปลูก"}
        description={
          planting === "cut"
            ? "เลือกแปลงที่ตัดวันเดียวกัน ปฏิทินจะเริ่มรอบใหม่จากวันตัด"
            : planting === "plan"
              ? "แปลงที่จะปลูก + วันที่วางแผน งาน “ปลูกตามแผน” จะขึ้นในปฏิทินให้มอบหมายและติดตามได้ เมื่อรายงานว่าปลูกแล้ว ระบบตั้งวันเพาะปลูกให้เอง"
              : "เลือกแปลงที่ปลูกวันเดียวกัน ระบบจะสร้างตารางงานให้อัตโนมัติ"
        }
        size="lg"
      >
        {planting && (
          <PlantingDateForm
            key={planting}
            mode={planting}
            subPlots={planting === "cut" ? cuttable : planting === "plan" ? unplanted : subPlots}
            canOldPlots={data.planTypesReady}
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

/** Step 36: what is left on the ground — plots not fully planted and harvest rounds not finished. */
function AreaFollowUps({ subPlots, canEdit, onEdit }: { subPlots: CropTaskData["subPlots"]; canEdit: boolean; onEdit: () => void }) {
  const partial = subPlots.filter((s) => s.plantedRai !== null && s.plantedRai !== undefined && s.plantedRai < s.areaRai - 0.01);
  const cutting = subPlots.filter((s) => s.cutProgress);
  if (!partial.length && !cutting.length) return null;
  const left = partial.reduce((t, s) => t + (s.areaRai - (s.plantedRai ?? 0)), 0);
  return (
    <section className="grid gap-3 md:grid-cols-2" aria-label="งานที่ต้องทำต่อ">
      {partial.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 font-semibold text-amber-900">
              <Sprout className="size-4" aria-hidden /> ปลูกยังไม่เต็มพื้นที่ {partial.length} แปลง · เหลือปลูก {rai(left)} ไร่
            </h2>
            {canEdit && (
              <button type="button" onClick={onEdit} className="shrink-0 text-xs font-medium text-amber-800 hover:underline">
                แก้ไข
              </button>
            )}
          </div>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {partial.slice(0, 30).map((s) => (
              <li key={s.id}>
                <PlotLink id={s.id} name={s.name} className="inline-flex rounded-full bg-white px-2.5 py-1 text-xs text-amber-900 ring-1 ring-amber-200">
                  {s.name} ปลูก {rai(s.plantedRai ?? 0)}/{rai(s.areaRai)} ไร่ ({s.areaRai ? Math.round(((s.plantedRai ?? 0) / s.areaRai) * 100) : 0}%)
                </PlotLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      {cutting.length > 0 && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4">
          <h2 className="flex items-center gap-1.5 font-semibold text-orange-900">
            <Scissors className="size-4" aria-hidden /> ตัดรอบนี้ยังไม่ครบ {cutting.length} แปลง
          </h2>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {cutting.slice(0, 30).map((s) => (
              <li key={s.id}>
                <PlotLink id={s.id} name={s.name} className="inline-flex rounded-full bg-white px-2.5 py-1 text-xs text-orange-900 ring-1 ring-orange-200">
                  {s.name} ตัดแล้ว {rai(s.cutProgress!.rai)}/{rai(s.cutProgress!.target)} ไร่ · เหลือ {rai(Math.max(0, s.cutProgress!.target - s.cutProgress!.rai))}
                </PlotLink>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-orange-800/80">รอบตัดถัดไปเริ่มนับเมื่อตัดครบ 95% ของไร่ที่ปลูกจริง</p>
        </div>
      )}
    </section>
  );
}

function Kpi({
  label,
  v,
  unit,
  sub,
  tone,
  icon: Icon,
  onClick,
}: {
  label: string;
  v: { n: number; plots: number; area: number };
  unit: string;
  sub?: string;
  tone: "overdue" | "due" | "soon" | "done";
  icon: typeof List;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  const c = {
    overdue: { fg: "#DC2626", bg: "bg-rose-50/70", border: "border-rose-200", icon: "bg-rose-100" },
    due: { fg: "#D97706", bg: "bg-amber-50/70", border: "border-amber-200", icon: "bg-amber-100" },
    soon: { fg: "#2563EB", bg: "bg-blue-50/70", border: "border-blue-200", icon: "bg-blue-100" },
    done: { fg: "#16A34A", bg: "bg-emerald-50/70", border: "border-emerald-200", icon: "bg-emerald-100" },
  }[tone];
  const muted = v.n === 0 && tone !== "done";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={clsx(
        "flex items-center gap-3 rounded-2xl border p-4 text-left shadow-sm transition",
        muted ? "border-slate-200 bg-white" : `${c.border} ${c.bg}`,
        onClick && "hover:shadow-md",
      )}
    >
      <span className={clsx("grid size-11 shrink-0 place-items-center rounded-full", muted ? "bg-slate-100" : c.icon)} style={{ color: muted ? "#94A3B8" : c.fg }}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-700">{label}</span>
        <span className="block text-2xl leading-tight font-bold sm:text-3xl" style={{ color: muted ? "#94A3B8" : c.fg }}>
          {v.n.toLocaleString("th-TH")} <span className="text-sm font-medium">{unit}</span>
        </span>
        <span className="block truncate text-xs text-[#64748B]">{sub ?? (v.n ? `${v.plots} แปลง · ${rai(v.area)} ไร่` : "ไม่มีงาน")}</span>
      </span>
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

/** Links from a task card to where its results live: daily report (PDF), activity, map, plot page. */
function ResultLinks({ tasks }: { tasks: ScheduledTask[] }) {
  const reported = tasks.filter((t) => t.report);
  if (!reported.length) return null;
  const dates = [...new Set(reported.map((t) => t.report!.date))].sort().reverse();
  const group = reported.find((t) => t.report!.activityGroupId)?.report!.activityGroupId ?? null;
  const link = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sky-700 underline-offset-2 hover:bg-sky-50 hover:underline";
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs sm:pl-[52px]">
      <span className="text-emerald-700">รายงานแล้ว {reported.length}/{tasks.length} แปลง:</span>
      {dates.slice(0, 3).map((d) => (
        <Link key={d} href={`/report/tasks?date=${d}`} className={link}>
          <FileText className="size-3" aria-hidden /> รายงาน {formatThaiShortDate(d)}
        </Link>
      ))}
      {group && (
        <Link href={`/activities?tab=list&edit=${group}`} className={link}>
          ดูในกิจกรรม
        </Link>
      )}
      {reported.some((t) => t.template.kind !== "cut") && (
        <Link href="/map?layer=work" className={link}>
          ดูบนแผนที่
        </Link>
      )}
      {reported.length === 1 && (
        <PlotLink id={reported[0].subPlot.id} name={reported[0].subPlot.name} className="px-1.5 text-sky-700">
          หน้าแปลง {reported[0].subPlot.name}
        </PlotLink>
      )}
    </div>
  );
}

/** Step 40b: one day of the month calendar — what can be done that day, assign or report from here. */
function DayPanel({
  day,
  plan,
  today,
  tasks,
  plotsTotal,
  plotsWithDates,
  canManage,
  canAssign,
  canReport,
  onAssign,
  onReport,
  onSetDates,
}: {
  day: string;
  plan: DayPlanRow | null;
  today: string;
  tasks: ScheduledTask[];
  plotsTotal: number;
  plotsWithDates: number;
  canManage: boolean;
  canAssign: boolean;
  canReport: boolean;
  onAssign: (tasks: ScheduledTask[]) => void;
  onReport: (tasks: ScheduledTask[]) => void;
  onSetDates: (kind: "plant" | "cut" | "plan") => void;
}) {
  const groups = groupTasks(tasks).sort((a, b) => STATUS_RANK[a.worst.status] - STATUS_RANK[b.worst.status]);
  const open = tasks.filter((t) => t.status !== "done");
  const unassigned = open.filter((t) => !t.assignment);
  const planBox = (
    <div className="space-y-2">
      {canManage && (
        <Link href={`/tasks/day?date=${day}`} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#166534] py-3 font-bold text-white">
          📋 {plan ? "เปิดแผนรายวันนี้ (แก้ / ส่งใหม่)" : "วางแผนวันนี้ + ส่งให้ทีม"}
        </Link>
      )}
      {plan && (plan.planned.length > 0 || plan.extras.length > 0) && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-sm">
          <p className="font-semibold text-emerald-900">
            แผนรายวัน{plan.recipients.length ? ` · ส่งแล้ว ${plan.recipients.filter((r) => r.ok).length} คน` : " · ยังไม่ได้ส่ง"}
          </p>
          <ul className="mt-1 space-y-0.5 text-slate-700">
            {plan.planned.map((x) => (
              <li key={x.key}>
                • {x.task_name} · {x.where} <span className="text-slate-500">({x.assignee_name || "ยังไม่มีคน"})</span>
              </li>
            ))}
            {plan.extras.map((x) => (
              <li key={x.id}>
                • {x.task_name}
                {qtyText(x.qty, x.unit) ? ` ${qtyText(x.qty, x.unit)}` : ""} <span className="text-slate-500">({extraWho(x) || "ยังไม่มีคน"})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  if (!groups.length)
    return (
      <div className="space-y-3 text-sm text-slate-600">
        {planBox}
        <p className="rounded-xl bg-slate-50 p-4 text-center text-base font-medium text-slate-700">วันนี้ไม่มีงานที่ระบบคำนวณจากปฏิทิน</p>
        <p>
          งานในปฏิทินคำนวณอัตโนมัติจาก<b>วันปลูก</b>และ<b>วันตัด</b>ของแต่ละแปลง ตอนนี้มีแปลงที่ตั้งวันแล้ว{" "}
          <b>
            {plotsWithDates} จาก {plotsTotal} แปลง
          </b>{" "}
          แปลงที่ยังไม่มีวันจะยังไม่มีงานขึ้นครับ
        </p>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => onSetDates("plant")}>
              <Sprout className="size-4" aria-hidden /> ตั้งวันเพาะปลูก
            </Button>
            <Button type="button" variant="secondary" onClick={() => onSetDates("cut")}>
              <Scissors className="size-4" aria-hidden /> บันทึกวันตัด
            </Button>
          </div>
        )}
        {canReport && day <= today && (
          <button type="button" className="text-sm font-medium text-emerald-700 underline" onClick={() => onReport([])}>
            + รายงานงานนอกแผนของวันนี้
          </button>
        )}
      </div>
    );

  return (
    <div className="space-y-3">
      {planBox}
      {canAssign && unassigned.length > 0 && (
        <Button type="button" className="w-full" onClick={() => onAssign(unassigned)}>
          <UserPlus className="size-4" aria-hidden /> มอบหมายงานที่ยังไม่มีคน ({groupTasks(unassigned).length} งาน)
        </Button>
      )}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {groups.map((g) => {
          const t = g.first;
          const c = PLAN_COLOR[planTypeOf(t.template.kind)] ?? PLAN_COLOR.other;
          const who = [...new Set(g.tasks.map((x) => x.assignment?.assigneeName).filter(Boolean))].join(", ");
          const pending = g.tasks.filter((x) => x.status !== "done");
          return (
            <li key={g.key} className="flex flex-wrap items-center gap-2 p-3" style={{ borderLeft: `5px solid ${c.bar}` }}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">
                  {t.template.name} <TaskStatusBadge task={g.worst} today={today} />
                </p>
                <p className="text-xs text-slate-500">
                  {t.subPlot.source} · {g.tasks.map((x) => x.subPlot.name).join(", ")} · {rai(g.area)} ไร่ · ทำได้ {windowLabel(t)}
                </p>
                <p className={clsx("text-xs", who ? "text-emerald-700" : "text-amber-700")}>{who ? `ผู้รับผิดชอบ: ${who}` : "ยังไม่มอบหมาย"}</p>
              </div>
              {pending.length > 0 && canAssign && (
                <button type="button" className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50" onClick={() => onAssign(pending)}>
                  มอบหมาย
                </button>
              )}
              {pending.length > 0 && canReport && day <= today && (
                <button type="button" className="rounded-lg bg-[#166534] px-3 py-1.5 text-sm font-medium text-white" onClick={() => onReport(pending)}>
                  รายงานผล
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
