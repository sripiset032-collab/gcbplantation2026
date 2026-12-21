"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import clsx from "clsx";
import { CalendarDays, CalendarRange, CircleCheck, ClipboardList, LoaderCircle, Plus } from "lucide-react";
import { submitTaskReport, type ReportPlotInput, type TaskReportInput } from "@/app/(app)/tasks/report-actions";
import { Modal } from "@/components/ui/modal";
import { inputClass } from "@/components/ui/form";
import { RaiInput } from "@/components/ui/rai-input";
import { KindIcon } from "@/components/tasks/task-ui";
import { QUESTION } from "@/components/tasks/task-record-form";
import { PLAN_COLOR } from "@/components/tasks/smart-views";
import { DelayCausePicker } from "@/components/tasks/delay-cause";
import { addDays, cycleWord, logSummary, PLAN_TYPES, planTypeOf, workArea, type CropTaskData, type ScheduledTask } from "@/lib/crop-tasks";
import { daysBetween, formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";
import { extraPeople, extraWho, qtyText, type DayExtra } from "@/lib/day-plan";
import { reportDayExtra } from "@/app/(app)/tasks/day-actions";

const TaskReportForm = dynamic(() => import("@/components/tasks/task-report-form").then((m) => m.TaskReportForm), {
  ssr: false,
  loading: () => <p className="py-8 text-center text-sm text-slate-500">กำลังโหลดฟอร์ม…</p>,
});

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

interface Group {
  key: string;
  tasks: ScheduledTask[];
  late: boolean;
}

/** Rai still to do: for a cut in progress, what is left of the round. */
function remainRai(t: ScheduledTask): number {
  if (t.template.kind === "cut" && t.subPlot.cutProgress) return Math.max(0, workArea(t.subPlot) - t.subPlot.cutProgress.rai);
  return workArea(t.subPlot);
}

function emptyReport(date: string, code: string, plots: ReportPlotInput[], over: Partial<TaskReportInput> = {}): TaskReportInput {
  return {
    report_date: date,
    template_code: code,
    plots,
    time_range: "",
    workers: null,
    hours: "",
    answer: "",
    amount_kg: "",
    stem_diameter_cm: "",
    stem_height_cm: "",
    stems_per_clump: "",
    note: "",
    photos: [],
    extras: [],
    ...over,
  };
}

export function TodayView({
  data,
  userId,
  userName,
  role,
  writablePlantIds,
  plants,
  initialAll,
  dayExtras = [],
  dayNote = "",
  extraResults = {},
}: {
  data: CropTaskData;
  userId: string;
  userName: string;
  role: Role;
  writablePlantIds: string[];
  plants: { id: string; name: string }[];
  initialAll: boolean;
  /** step 41: tasks added by hand in today's day plan */
  dayExtras?: DayExtra[];
  dayNote?: string;
  /** step 41b: answers already given today (extra id → result) */
  extraResults?: Record<string, { result: string; actualQty: number | null }>;
}) {
  const { today, tasks, subPlots } = data;
  const writable = useMemo(() => new Set(writablePlantIds), [writablePlantIds]);
  const mineCount = tasks.filter((t) => t.assignment?.assigneeId === userId && (t.status === "due" || t.status === "overdue")).length;
  // Default: my tasks when I have any, else everything I can work on
  const [all, setAll] = useState(initialAll || mineCount === 0);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<ScheduledTask[] | null>(null);

  const scoped = tasks.filter((t) => writable.has(t.subPlot.plantId) && (all || t.assignment?.assigneeId === userId));
  // reported today as "บางส่วน" / "เลื่อน" = handled for today (the task stays open in the calendar)
  const handledToday = (t: ScheduledTask) => t.report?.date === today && (t.report.result === "partial" || t.report.result === "moved");
  const open = scoped.filter((t) => (t.status === "due" || t.status === "overdue") && !handledToday(t));
  const doneToday = scoped.filter((t) => (t.log && t.log.doneDate === today) || handledToday(t));

  const m = new Map<string, ScheduledTask[]>();
  for (const t of open) {
    const k = `${t.template.code}|${t.subPlot.source}|${t.status}|${t.cycleStart}`;
    m.set(k, [...(m.get(k) ?? []), t]);
  }
  const groups: Group[] = [...m.entries()]
    .map(([key, list]) => ({ key, tasks: list, late: list[0].status === "overdue" }))
    .sort((a, b) => Number(b.late) - Number(a.late) || a.tasks[0].windowEnd.localeCompare(b.tasks[0].windowEnd));

  const late = groups.filter((g) => g.late).length;
  const dow = DOW[new Date(`${today}T00:00:00Z`).getUTCDay()];

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-10">
      <header className="-mx-4 -mt-4 bg-[#1f5a2e] px-4 pt-4 pb-4 text-white sm:mx-0 sm:mt-0 sm:rounded-2xl">
        <p className="text-sm text-emerald-100">GCB Plantation · {all ? "งานทั้งหมด" : `งานของ${userName ? `คุณ${userName}` : "ฉัน"}`}</p>
        <h1 className="text-2xl font-bold">
          งานวันนี้ · {dow} {formatThaiShortDate(today)}
        </h1>
        <div className="mt-2 flex flex-wrap gap-2 text-sm font-semibold">
          {late > 0 && <span className="rounded-full bg-red-100 px-3 py-0.5 text-red-700">เลยกำหนด {late}</span>}
          <span className="rounded-full bg-yellow-100 px-3 py-0.5 text-yellow-800">ต้องทำ {groups.length - late}</span>
          <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-emerald-800">เสร็จวันนี้ {doneToday.length}</span>
        </div>
      </header>

      <nav className="flex flex-wrap items-center gap-2" aria-label="มุมมอง">
        <span className="rounded-full bg-[#1f5a2e] px-4 py-1.5 text-sm font-semibold text-white">วันนี้</span>
        <Link href="/tasks/week" className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-700">
          <CalendarRange className="size-4" aria-hidden /> สัปดาห์นี้
        </Link>
        <Link href="/tasks?view=calendar" className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-700">
          <CalendarDays className="size-4" aria-hidden /> ปฏิทิน
        </Link>
        {(mineCount > 0 || role === "owner" || role === "executive") && (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="ml-auto rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-600"
          >
            {all ? `ดูเฉพาะงานของฉัน (${mineCount})` : "ดูงานทั้งหมด"}
          </button>
        )}
      </nav>

      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {notice}
        </p>
      )}

      {dayNote && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">📋 {dayNote}</p>}
      {dayExtras
        .filter((e) => all || extraPeople(e).includes(userId))
        .map((e) => (
          <ExtraCard
            key={e.id}
            extra={e}
            today={today}
            answered={extraResults[e.id] ?? null}
            plotName={subPlots.find((s) => s.id === e.sub_plot_id)?.name ?? ""}
            plantName={plants.find((p) => p.id === e.plant_id)?.name ?? ""}
            onSaved={(m) => {
              setNotice(m);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        ))}

      {!data.ready ? (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-600">ยังไม่ได้ตั้งค่าปฏิทินงาน (SQL ขั้นที่ 17)</p>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <CircleCheck className="mx-auto size-10 text-emerald-600" aria-hidden />
          <p className="mt-2 font-semibold text-slate-800">ไม่มีงานค้างวันนี้</p>
          <p className="mt-1 text-sm text-slate-500">
            {all ? "ดูงานล่วงหน้าได้ที่ “สัปดาห์นี้” หรือ “ปฏิทิน”" : "ยังไม่มีงานที่มอบหมายให้คุณ กด “ดูงานทั้งหมด” เพื่อดูงานของทุกคน"}
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <TaskCard
            key={g.key}
            group={g}
            today={today}
            showWho={all}
            onDetail={() => setDetail(g.tasks)}
            onSaved={(m) => {
              setNotice(m);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        ))
      )}

      {doneToday.length > 0 && (
        <section className="space-y-2 pt-2">
          <h2 className="text-sm font-semibold text-slate-500">เสร็จแล้ววันนี้</h2>
          {doneToday.map((t) => (
            <div key={t.key} className="flex items-center gap-3 rounded-2xl border-l-4 border-emerald-500 bg-white/70 px-4 py-2.5 text-sm">
              <CircleCheck className="size-5 shrink-0 text-emerald-600" aria-hidden />
              <span className="min-w-0 flex-1">
                <b>{t.template.name}</b> · {t.subPlot.source} {t.subPlot.name}
                {t.log && t.log.doneDate === today ? (
                  <span className="text-slate-500"> · {logSummary(t.template.kind, t.log)}{t.log.creatorName ? ` · ${t.log.creatorName}` : ""}</span>
                ) : (
                  t.report && <span className="text-amber-700"> · {t.report.result === "partial" ? "ทำบางส่วน" : "เลื่อนไปวันอื่น"}</span>
                )}
              </span>
            </div>
          ))}
        </section>
      )}

      <button
        type="button"
        onClick={() => setDetail([])}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-400 bg-white py-4 font-semibold text-slate-700 hover:border-emerald-600 hover:text-emerald-700"
      >
        <Plus className="size-5" aria-hidden /> งานนอกแผน
      </button>

      <p className="text-center text-xs text-slate-500">
        <Link href={`/report/tasks?date=${today}`} className="inline-flex items-center gap-1 underline">
          <ClipboardList className="size-3.5" aria-hidden /> รายงานประจำวัน (PDF แผนเทียบจริง)
        </Link>
      </p>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail?.[0] ? `รายงานผล: ${detail[0].template.name}` : "รายงานงานนอกแผน"}
        description={detail?.length ? "ใส่รูป · วาดพื้นที่บนแผนที่ · ผูกค่าใช้จ่าย (ไม่กรอกก็ได้)" : "งานที่ทำวันนี้ที่ไม่อยู่ในแผน"}
        size="lg"
      >
        {detail && (
          <TaskReportForm
            key={detail.map((t) => t.key).join(",") || "extra"}
            tasks={detail}
            today={today}
            subPlots={subPlots.filter((s) => writable.has(s.plantId))}
            plants={plants}
            onDone={(m) => {
              setDetail(null);
              setNotice(m);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

type Mode = null | "done-ask" | "partial" | "not";

function TaskCard({
  group,
  today,
  showWho,
  onDetail,
  onSaved,
}: {
  group: Group;
  today: string;
  showWho: boolean;
  onDetail: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const t = group.tasks[0];
  const kind = t.template.kind;
  const plan = planTypeOf(kind);
  const color = PLAN_COLOR[plan] ?? PLAN_COLOR.other;
  const planShort = PLAN_TYPES.find((p) => p.id === plan)?.short ?? "";
  const q = QUESTION[kind];
  const total = group.tasks.reduce((s, x) => s + remainRai(x), 0);
  const lateDays = group.late ? daysBetween(t.windowEnd, today) : 0;
  const who = [...new Set(group.tasks.map((x) => x.assignment?.assigneeName ?? "ยังไม่มอบหมาย"))].join(", ");

  const [mode, setMode] = useState<Mode>(null);
  const [rais, setRais] = useState<Record<string, string>>({});
  const [movedTo, setMovedTo] = useState(addDays(today, 1));
  const [notKind, setNotKind] = useState<"moved" | "skipped">("moved");
  const [reason, setReason] = useState("");
  const [cause, setCause] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function send(input: TaskReportInput, okText: string) {
    setError(null);
    start(async () => {
      const r = await submitTaskReport(input);
      if (!r.ok) return setError(r.error);
      setMode(null);
      router.refresh();
      onSaved(r.message ? `${okText} · ${r.message}` : okText);
    });
  }

  const label = `${t.template.name} · ${t.subPlot.source} ${group.tasks.map((x) => x.subPlot.name).join(", ")}`;

  function done(answer: "" | "yes" | "no" = "") {
    if (kind === "harvest_check") return onDetail(); // needs measurements
    if (q && !answer) return setMode("done-ask");
    send(
      emptyReport(
        today,
        t.template.code,
        group.tasks.map((x) => ({ sub_plot_id: x.subPlot.id, result: "done", actual_rai: remainRai(x) || null, moved_to: null, work_areas: [], note: "" })),
        { answer: kind === "fertilizer" && !answer ? "yes" : answer },
      ),
      `บันทึกแล้ว: ${label} เสร็จ`,
    );
  }

  function savePartial() {
    const plots: ReportPlotInput[] = [];
    for (const x of group.tasks) {
      const v = (rais[x.subPlot.id] ?? "").trim().replace(/,/g, "");
      if (!v) continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) return setError(`ไร่ของ ${x.subPlot.name} ไม่ถูกต้อง`);
      plots.push({ sub_plot_id: x.subPlot.id, result: n >= remainRai(x) - 0.01 ? "done" : "partial", actual_rai: n, moved_to: n >= remainRai(x) - 0.01 ? null : movedTo || null, work_areas: [], note: reason.trim(), delay_cause: n >= remainRai(x) - 0.01 ? undefined : cause });
    }
    if (!plots.length) return setError("กรุณาใส่ไร่ที่ทำได้วันนี้อย่างน้อย 1 แปลง");
    if (plots.some((p) => p.result !== "done") && !cause) return setError("กรุณาเลือกว่าติดปัญหาอะไร");
    if (movedTo && movedTo <= today) return setError("วันที่ทำส่วนที่เหลือต้องหลังวันนี้");
    send(emptyReport(today, t.template.code, plots, { answer: kind === "fertilizer" ? "yes" : q ? "yes" : "" }), `บันทึกแล้ว: ${label} ทำบางส่วน`);
  }

  function saveNot() {
    if (notKind === "moved" && (!movedTo || movedTo <= today)) return setError("กรุณาเลือกวันที่จะทำแทน (หลังวันนี้)");
    if (!cause) return setError("กรุณาเลือกว่าติดปัญหาอะไร");
    send(
      emptyReport(
        today,
        t.template.code,
        group.tasks.map((x) => ({ sub_plot_id: x.subPlot.id, result: notKind, actual_rai: 0, moved_to: notKind === "moved" ? movedTo : null, work_areas: [], note: reason.trim(), delay_cause: cause })),
        { note: reason.trim() },
      ),
      notKind === "moved" ? `บันทึกแล้ว: ${label} เลื่อนไป ${formatThaiShortDate(movedTo)}` : `บันทึกแล้ว: ${label} ไม่ต้องทำรอบนี้`,
    );
  }

  return (
    <article className={clsx("rounded-2xl bg-white p-4 shadow-sm", mode && "ring-2 ring-amber-200")} style={{ borderLeft: `6px solid ${color.bar}` }}>
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold" style={{ background: color.soft, color: color.text }}>
          <KindIcon kind={kind} className="size-5 rounded-md bg-transparent! [&_svg]:size-3.5" /> {t.template.name}
        </span>
        <span className={clsx("shrink-0 text-sm", group.late ? "font-bold text-red-600" : "text-slate-500")}>
          {group.late ? `เลยกำหนด ${lateDays} วัน` : `ทำได้ถึง ${formatThaiShortDate(t.windowEnd)}`}
        </span>
      </div>
      <h3 className="mt-1.5 text-lg font-bold text-slate-900">
        {t.subPlot.source} · {group.tasks.map((x) => x.subPlot.name).join(", ")}
      </h3>
      <p className="text-sm text-slate-500">
        {group.tasks.length > 1 ? `${group.tasks.length} แปลง · ` : ""}
        {rai(total)} ไร่{kind === "cut" && t.subPlot.cutProgress ? ` (ตัดแล้ว ${rai(t.subPlot.cutProgress.rai)}/${rai(t.subPlot.cutProgress.target)})` : ""} · {planShort} วันที่{" "}
        {t.template.dayOffset} {cycleWord(t.cycleKind)} ({formatThaiShortDate(t.cycleStart)})
        {showWho && <> · {who}</>}
      </p>

      {mode === null && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button type="button" disabled={pending} onClick={() => done()} className="rounded-xl bg-green-600 py-3 text-base font-bold text-white disabled:opacity-60">
            {pending ? <LoaderCircle className="mx-auto size-5 animate-spin" aria-label="กำลังบันทึก" /> : "✅ เสร็จ"}
          </button>
          <button type="button" disabled={pending} onClick={() => setMode("partial")} className="rounded-xl border border-amber-300 bg-amber-50 py-3 text-base font-bold text-amber-800">
            🟡 บางส่วน
          </button>
          <button type="button" disabled={pending} onClick={() => setMode("not")} className="rounded-xl border border-red-300 bg-white py-3 text-base font-bold text-red-700">
            ✖ ไม่ได้ทำ
          </button>
        </div>
      )}

      {mode === "done-ask" && q && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
          <p className="font-semibold text-slate-800">{q.label}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={pending} onClick={() => done("yes")} className="rounded-xl bg-green-600 py-3 font-bold text-white">
              {q.yes}
            </button>
            <button type="button" disabled={pending} onClick={() => done("no")} className="rounded-xl border border-slate-300 bg-white py-3 font-bold text-slate-700">
              {q.no}
            </button>
          </div>
        </div>
      )}

      {mode === "partial" && (
        <div className="mt-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3">
          <p className="font-semibold text-amber-900">🟡 วันนี้ทำได้กี่ไร่?</p>
          {group.tasks.map((x) => (
            <div key={x.subPlot.id} className="flex items-start gap-2">
              {group.tasks.length > 1 && <span className="w-20 shrink-0 pt-3 text-sm font-medium">{x.subPlot.name}</span>}
              <div className="min-w-0 flex-1">
                <RaiInput
                  label={x.subPlot.name}
                  size="lg"
                  value={rais[x.subPlot.id] ?? ""}
                  onChange={(v) => setRais((r) => ({ ...r, [x.subPlot.id]: v }))}
                />
                <span className="block text-xs text-slate-500">จากที่เหลือ {rai(remainRai(x))} ไร่</span>
              </div>
            </div>
          ))}
          <label className="flex flex-wrap items-center gap-2 text-sm">
            ส่วนที่เหลือจะทำวันที่
            <input type="date" className={clsx(inputClass, "w-auto py-1.5")} min={addDays(today, 1)} value={movedTo} onChange={(e) => setMovedTo(e.target.value)} />
          </label>
          <DelayCausePicker value={cause} onChange={setCause} />
          <input className={inputClass} placeholder="รายละเอียดปัญหา (ถ้ามี)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          <CardActions pending={pending} onSave={savePartial} onCancel={() => setMode(null)} onDetail={onDetail} />
        </div>
      )}

      {mode === "not" && (
        <div className="mt-3 space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3">
          <div className="grid grid-cols-2 gap-2">
            {(["moved", "skipped"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setNotKind(k)}
                className={clsx("rounded-xl border py-2.5 text-sm font-semibold", notKind === k ? "border-red-500 bg-white text-red-700 ring-2 ring-red-200" : "border-slate-200 bg-white text-slate-600")}
              >
                {k === "moved" ? "เลื่อนไปทำวันอื่น" : "ไม่ต้องทำรอบนี้"}
              </button>
            ))}
          </div>
          {notKind === "moved" && (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              จะทำวันที่
              <input type="date" className={clsx(inputClass, "w-auto py-1.5")} min={addDays(today, 1)} value={movedTo} onChange={(e) => setMovedTo(e.target.value)} />
            </label>
          )}
          <DelayCausePicker value={cause} onChange={setCause} />
          <input className={inputClass} placeholder="รายละเอียดปัญหา เช่น รถตัดสายพานขาด รออะไหล่" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          <CardActions pending={pending} onSave={saveNot} onCancel={() => setMode(null)} />
        </div>
      )}

      {error && <p className="mt-2 text-sm font-medium text-red-600">{error}</p>}

      {mode === null && (
        <button type="button" onClick={onDetail} className="mt-2 text-sm text-slate-500 underline-offset-2 hover:underline">
          ▸ รายละเอียดเพิ่ม (รูป · วงบนแผนที่ · ค่าใช้จ่าย) ไม่กรอกก็ได้
        </button>
      )}
    </article>
  );
}

function CardActions({ pending, onSave, onCancel, onDetail }: { pending: boolean; onSave: () => void; onCancel: () => void; onDetail?: () => void }) {
  return (
    <div className="space-y-2 pt-1">
      <button type="button" disabled={pending} onClick={onSave} className="w-full rounded-xl bg-green-600 py-3 font-bold text-white disabled:opacity-60">
        {pending ? <LoaderCircle className="mx-auto size-5 animate-spin" aria-label="กำลังบันทึก" /> : "บันทึก"}
      </button>
      <div className="flex justify-between text-sm">
        <button type="button" onClick={onCancel} className="text-slate-500">
          ยกเลิก
        </button>
        {onDetail && (
          <button type="button" onClick={onDetail} className="text-slate-500 underline-offset-2 hover:underline">
            ▸ รายละเอียดเพิ่ม (รูป · แผนที่ · ค่าใช้จ่าย)
          </button>
        )}
      </div>
    </div>
  );
}

const RESULT_TH: Record<string, string> = { done: "เสร็จแล้ว", partial: "ทำบางส่วน", moved: "เลื่อนไปวันอื่น", skipped: "ไม่ต้องทำ" };

/** Step 41b: a task from the day plan (area + quantity) — answer with ✅ / 🟡 / ✖. */
function ExtraCard({
  extra: e,
  today,
  answered,
  plotName,
  plantName,
  onSaved,
}: {
  extra: DayExtra;
  today: string;
  answered: { result: string; actualQty: number | null } | null;
  plotName: string;
  plantName: string;
  onSaved: (m: string) => void;
}) {
  const router = useRouter();
  const color = PLAN_COLOR[e.plan_type ?? "other"] ?? PLAN_COLOR.other;
  const [mode, setMode] = useState<null | "partial" | "not">(null);
  const [qty, setQty] = useState("");
  const [movedTo, setMovedTo] = useState(addDays(today, 1));
  const [notKind, setNotKind] = useState<"moved" | "skipped">("moved");
  const [reason, setReason] = useState("");
  const [cause, setCause] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const target = qtyText(e.qty, e.unit);
  const label = `${e.task_name}${plotName ? ` แปลง ${plotName}` : ""}`;

  function send(result: "done" | "partial" | "moved" | "skipped", actual: number | null, moved: string | null, note: string) {
    setError(null);
    if (result !== "done" && !cause) return setError("กรุณาเลือกว่าติดปัญหาอะไร");
    start(async () => {
      const r = await reportDayExtra({ date: today, extra_id: e.id, result, actual_qty: actual, moved_to: moved, note, delay_cause: result === "done" ? undefined : cause });
      if (!r.ok) return setError(r.error);
      setMode(null);
      router.refresh();
      onSaved(`บันทึกแล้ว: ${label} ${RESULT_TH[result]}`);
    });
  }

  return (
    <article className="rounded-2xl bg-white p-4 shadow-sm" style={{ borderLeft: `6px solid ${color.bar}` }}>
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-full px-2.5 py-0.5 text-sm font-semibold" style={{ background: color.soft, color: color.text }}>
          📋 แผนรายวัน
        </span>
        {answered && <span className="text-sm font-semibold text-emerald-700">✓ {RESULT_TH[answered.result] ?? answered.result}{answered.actualQty !== null ? ` ${qtyText(answered.actualQty, e.unit)}` : ""}</span>}
      </div>
      <h3 className="mt-1.5 text-lg font-bold text-slate-900">
        {e.task_name}
        {plotName ? ` · แปลง ${plotName}` : ""}
      </h3>
      <p className="text-sm text-slate-500">
        {plantName}
        {target ? ` · เป้า ${target}` : ""}
        {extraWho(e) ? ` · ${extraWho(e)}` : ""}
        {e.note ? ` · ${e.note}` : ""}
      </p>

      {mode === null && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button type="button" disabled={pending} onClick={() => send("done", null, null, "")} className="rounded-xl bg-green-600 py-3 text-base font-bold text-white disabled:opacity-60">
            {pending ? <LoaderCircle className="mx-auto size-5 animate-spin" aria-label="กำลังบันทึก" /> : "✅ เสร็จ"}
          </button>
          <button type="button" disabled={pending} onClick={() => setMode("partial")} className="rounded-xl border border-amber-300 bg-amber-50 py-3 text-base font-bold text-amber-800">
            🟡 บางส่วน
          </button>
          <button type="button" disabled={pending} onClick={() => setMode("not")} className="rounded-xl border border-red-300 bg-white py-3 text-base font-bold text-red-700">
            ✖ ไม่ได้ทำ
          </button>
        </div>
      )}

      {mode === "partial" && (
        <div className="mt-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3">
          <p className="font-semibold text-amber-900">🟡 วันนี้ทำได้เท่าไร{target ? ` (เป้า ${target})` : ""}?</p>
          <label className="flex items-center gap-2">
            <input type="number" inputMode="decimal" min="0" step="0.5" className={clsx(inputClass, "text-lg")} value={qty} onChange={(ev) => setQty(ev.target.value)} />
            <span className="shrink-0">{e.unit || ""}</span>
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            ส่วนที่เหลือจะทำวันที่
            <input type="date" className={clsx(inputClass, "w-auto py-1.5")} min={addDays(today, 1)} value={movedTo} onChange={(ev) => setMovedTo(ev.target.value)} />
          </label>
          <DelayCausePicker value={cause} onChange={setCause} />
          <input className={inputClass} placeholder="รายละเอียดปัญหา (ถ้ามี)" value={reason} onChange={(ev) => setReason(ev.target.value)} maxLength={300} />
          <CardActions
            pending={pending}
            onSave={() => {
              if (!qty.trim()) return setError("กรุณาใส่จำนวนที่ทำได้");
              send("partial", Number(qty), movedTo || null, reason);
            }}
            onCancel={() => setMode(null)}
          />
        </div>
      )}

      {mode === "not" && (
        <div className="mt-3 space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3">
          <div className="grid grid-cols-2 gap-2">
            {(["moved", "skipped"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setNotKind(k)}
                className={clsx("rounded-xl border py-2.5 text-sm font-semibold", notKind === k ? "border-red-500 bg-white text-red-700 ring-2 ring-red-200" : "border-slate-200 bg-white text-slate-600")}
              >
                {k === "moved" ? "เลื่อนไปทำวันอื่น" : "ไม่ต้องทำ"}
              </button>
            ))}
          </div>
          {notKind === "moved" && (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              จะทำวันที่
              <input type="date" className={clsx(inputClass, "w-auto py-1.5")} min={addDays(today, 1)} value={movedTo} onChange={(ev) => setMovedTo(ev.target.value)} />
            </label>
          )}
          <DelayCausePicker value={cause} onChange={setCause} />
          <input className={inputClass} placeholder="รายละเอียดปัญหา เช่น รถตัดสายพานขาด รออะไหล่" value={reason} onChange={(ev) => setReason(ev.target.value)} maxLength={300} />
          <CardActions pending={pending} onSave={() => send(notKind, 0, notKind === "moved" ? movedTo : null, reason)} onCancel={() => setMode(null)} />
        </div>
      )}
      {error && <p className="mt-2 text-sm font-medium text-red-600">{error}</p>}
    </article>
  );
}
