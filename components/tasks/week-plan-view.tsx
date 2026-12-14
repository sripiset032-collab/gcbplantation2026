"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ArrowLeft, CalendarRange, ChevronLeft, ChevronRight, CircleCheck, ClipboardCheck, FileText, Mail, MessageSquareText, PlusCircle, Send, Trash2, TriangleAlert, UserRound } from "lucide-react";
import { Button, FormError, inputClass } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { KindIcon } from "@/components/tasks/task-ui";
import { deleteWeekReply, replyWeekPlan, sendWeekPlan } from "@/app/(app)/tasks/week-actions";
import { addDays, type CropTaskData, type ScheduledTask } from "@/lib/crop-tasks";
import { REPLY_LABEL, thaiDate, weekGroups, weekLabel, weekTasks, type ReplyStatus, type WeekPlanRow, type WeekReplyRow } from "@/lib/week-plan";
import type { Role } from "@/lib/types";

const TaskReportForm = dynamic(() => import("@/components/tasks/task-report-form").then((m) => m.TaskReportForm), {
  ssr: false,
  loading: () => <p className="py-8 text-center text-sm text-slate-500">กำลังโหลดฟอร์ม…</p>,
});

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const STATUS_TONE: Record<ReplyStatus, string> = {
  on_plan: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  partly: "bg-amber-50 text-amber-800 ring-amber-600/25",
  off_plan: "bg-rose-50 text-rose-700 ring-rose-600/20",
};
const time = (iso: string) =>
  iso ? new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(new Date(iso)) : "";

/** Step 36: the week's plan per person, sending it by email, and replies (ตามแผนไหม + เพิ่มเติม). */
export function WeekPlanView({
  data,
  week,
  today,
  role,
  userId,
  ready,
  reportReady,
  plans,
  replies,
  plantId,
  scopeName,
  writablePlantIds,
  plants,
}: {
  data: CropTaskData;
  week: string;
  today: string;
  role: Role;
  userId: string;
  ready: boolean;
  reportReady: boolean;
  plans: WeekPlanRow[];
  replies: WeekReplyRow[];
  plantId: string | null;
  scopeName: string;
  writablePlantIds: string[];
  plants: { id: string; name: string }[];
}) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";
  const writable = useMemo(() => new Set(writablePlantIds), [writablePlantIds]);
  const all = useMemo(() => weekTasks(data.tasks, week), [data.tasks, week]);
  const [who, setWho] = useState(canManage ? "" : "mine");
  const [reporting, setReporting] = useState<ScheduledTask[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [sending, startSend] = useTransition();
  const [status, setStatus] = useState<ReplyStatus>("on_plan");
  const [reply, setReply] = useState("");
  const [replyErr, setReplyErr] = useState<string | null>(null);
  const [replying, startReply] = useTransition();

  const people = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of all) if (t.assignment) m.set(t.assignment.assigneeId, t.assignment.assigneeName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "th"));
  }, [all]);
  const shown = all.filter((t) => (who === "mine" ? t.assignment?.assigneeId === userId : who === "none" ? !t.assignment : who ? t.assignment?.assigneeId === who : true));

  // One section per person (unassigned last)
  const sections = useMemo(() => {
    const m = new Map<string, { id: string; name: string; tasks: ScheduledTask[] }>();
    for (const t of shown) {
      const id = t.assignment?.assigneeId ?? "";
      const s = m.get(id) ?? { id, name: t.assignment ? (id === userId ? `${t.assignment.assigneeName} (คุณ)` : t.assignment.assigneeName) : "ยังไม่มอบหมาย", tasks: [] };
      s.tasks.push(t);
      m.set(id, s);
    }
    return [...m.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name, "th"));
  }, [shown, userId]);

  const planned = shown.length;
  const done = shown.filter((t) => t.status === "done").length;
  const onPlan = shown.filter((t) => t.status === "done" && (!t.log || t.log.doneDate <= t.windowEnd) && !t.log?.skipped).length;
  const late = shown.filter((t) => t.status === "overdue").length;
  const end = addDays(week, 6);
  const isPast = end < today;

  function send() {
    setSendErr(null);
    startSend(async () => {
      const r = await sendWeekPlan({ week_start: week, note, plant_id: plantId });
      if (!r.ok) return setSendErr(r.error);
      setNote("");
      router.refresh();
      setNotice(
        `ส่งแผนสัปดาห์ให้ ${r.sent} คนแล้ว${r.failed?.length ? ` · ส่งไม่สำเร็จ: ${r.failed.join(", ")}` : ""}${r.unassigned ? ` · ยังไม่มอบหมาย ${r.unassigned} งาน (ไม่ได้ส่ง)` : ""}`,
      );
    });
  }
  function submitReply(e: React.FormEvent) {
    e.preventDefault();
    setReplyErr(null);
    startReply(async () => {
      const r = await replyWeekPlan({ week_start: week, status, note: reply });
      if (!r.ok) return setReplyErr(r.error);
      setReply("");
      setStatus("on_plan");
      router.refresh();
      setNotice("ส่งคำตอบกลับแล้ว ผู้ส่งแผนจะได้รับอีเมลแจ้ง");
    });
  }

  return (
    <div className="space-y-5" data-wide-page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/tasks" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
            <ArrowLeft className="size-4" aria-hidden /> ปฏิทินงาน
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-[#166534]">
            <CalendarRange className="size-7" aria-hidden /> แผนงานสัปดาห์
          </h1>
          <p className="text-sm text-slate-500">
            {scopeName} · ส่งแผนให้ผู้รับผิดชอบ แล้วให้ตอบกลับว่าเป็นไปตามแผนไหม
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Link href={`/tasks/week?start=${addDays(week, -7)}`} aria-label="สัปดาห์ก่อน" className="grid size-9 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
          <p className="min-w-52 text-center font-semibold text-slate-900">{weekLabel(week)}</p>
          <Link href={`/tasks/week?start=${addDays(week, 7)}`} aria-label="สัปดาห์ถัดไป" className="grid size-9 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
          <Link href="/tasks/week" className="ml-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            สัปดาห์นี้
          </Link>
        </div>
      </div>

      {!ready && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ยังไม่ได้รัน SQL ขั้นที่ 36 (step36-planted-week-plan.sql) ใน Supabase จึงยังส่งแผน/ตอบกลับไม่ได้ (ดูรายการงานได้ตามปกติ)
        </p>
      )}
      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CircleCheck className="size-4 shrink-0" aria-hidden /> {notice}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="งานในแผนสัปดาห์นี้" value={planned ? `${planned} งาน` : "N/A"} sub={`${new Set(shown.map((t) => t.subPlot.id)).size} แปลง`} tone="#166534" />
        <Tile label="บันทึก/รายงานแล้ว" value={planned ? `${done}/${planned}` : "N/A"} sub={planned ? `${Math.round((done / planned) * 100)}%` : "ไม่มีงาน"} tone="#16A34A" />
        <Tile label="ทำทันช่วงที่กำหนด" value={done ? `${onPlan}/${done}` : "N/A"} sub={done ? `${Math.round((onPlan / done) * 100)}% ของงานที่ทำแล้ว` : "ยังไม่มีงานที่ทำ"} tone="#2563EB" />
        <Tile label="เลยกำหนด" value={`${late} งาน`} sub={late ? "ต้องเร่ง/อธิบายในคำตอบกลับ" : "ไม่มี"} tone={late ? "#DC2626" : "#64748B"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="ผู้รับผิดชอบ" className={clsx(inputClass, "sm:w-56")} value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">ทุกคน</option>
              <option value="mine">งานของฉัน</option>
              {canManage && <option value="none">ยังไม่มอบหมาย</option>}
              {people
                .filter(([id]) => id !== userId)
                .map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </select>
            {reportReady && writablePlantIds.length > 0 && (
              <Button type="button" variant="secondary" onClick={() => { setNotice(null); setReporting([]); }}>
                <PlusCircle className="size-4" aria-hidden /> เพิ่มงานนอกแผน
              </Button>
            )}
            <Link href={`/report/tasks?date=${today}`} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-sky-700 hover:bg-sky-50">
              <FileText className="size-4" aria-hidden /> รายงานประจำวัน (PDF)
            </Link>
          </div>

          {sections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ไม่มีงานในสัปดาห์นี้</div>
          ) : (
            sections.map((s) => {
              const groups = weekGroups(s.tasks);
              const sDone = s.tasks.filter((t) => t.status === "done").length;
              return (
                <section key={s.id || "none"} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                    <h2 className={clsx("flex items-center gap-2 font-semibold", s.id ? "text-slate-900" : "text-amber-800")}>
                      {s.id ? <UserRound className="size-4 text-sky-700" aria-hidden /> : <TriangleAlert className="size-4" aria-hidden />} {s.name}
                    </h2>
                    <span className="text-xs text-slate-500">
                      {groups.length} งาน · ทำแล้ว {sDone}/{s.tasks.length} แปลง
                    </span>
                  </header>
                  <ul className="divide-y divide-slate-100">
                    {groups.map((g) => {
                      const pending = g.tasks.filter((t) => t.status !== "done" && data.ready && writable.has(t.subPlot.plantId));
                      const allDone = g.done === g.tasks.length;
                      return (
                        <li key={g.key} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                          <KindIcon kind={g.tasks[0].template.kind} className="size-9 rounded-lg [&_svg]:size-4" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-800">
                              {g.taskName}
                              {g.overdue && <span className="ml-1.5 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">เลยกำหนด</span>}
                              {allDone && <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">ทำแล้ว</span>}
                            </p>
                            <p className="text-xs text-slate-500">
                              {g.plots.join(", ")} · {rai(g.area)} ไร่ · {g.windowStart === g.windowEnd ? thaiDate(g.dueDate) : `${thaiDate(g.windowStart)} – ${thaiDate(g.windowEnd)}`}
                              {g.done > 0 && !allDone && <span className="text-emerald-700"> · ทำแล้ว {g.done}/{g.tasks.length}</span>}
                            </p>
                          </div>
                          {reportReady && pending.length > 0 && (
                            <Button type="button" className="px-3 py-1.5" onClick={() => { setNotice(null); setReporting(pending); }}>
                              <ClipboardCheck className="size-4" aria-hidden /> รายงานผล
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}
        </div>

        <aside className="space-y-4">
          {canManage && (
            <section className="rounded-2xl border border-emerald-200 bg-[#F0FDF4] p-4">
              <h2 className="flex items-center gap-2 font-semibold text-emerald-900">
                <Mail className="size-4" aria-hidden /> ส่งแผนสัปดาห์ทางอีเมล
              </h2>
              <p className="mt-1 text-xs text-emerald-900/80">ส่งให้ทุกคนที่มีงานมอบหมายในสัปดาห์นี้ คนละ 1 ฉบับ (เฉพาะงานที่ยังไม่ทำ) พร้อมปุ่มเปิดหน้านี้เพื่อรายงานผลและตอบกลับ</p>
              <textarea rows={3} maxLength={1000} className={clsx(inputClass, "mt-3")} placeholder="ข้อความถึงทีม (ไม่บังคับ) เช่น สัปดาห์นี้เน้นรดน้ำแปลง A1 ให้ครบ" value={note} onChange={(e) => setNote(e.target.value)} />
              <FormError message={sendErr} />
              <Button type="button" className="mt-2 w-full" pending={sending} disabled={!ready || isPast} onClick={send}>
                <Send className="size-4" aria-hidden /> {plans.length ? "ส่งแผนอีกครั้ง" : "ส่งแผนสัปดาห์นี้"}
              </Button>
              {isPast && <p className="mt-1 text-xs text-slate-500">สัปดาห์นี้ผ่านไปแล้ว</p>}
              {plans.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
                  {plans.map((p) => (
                    <li key={p.id} className="rounded-lg bg-white/70 px-2.5 py-1.5">
                      ส่งเมื่อ {time(p.sentAt)} {p.sentByName && `โดย ${p.sentByName}`} ·{" "}
                      {p.recipients.map((r) => (
                        <span key={r.user_id} className={r.ok ? "text-emerald-700" : "text-rose-600"} title={r.error}>
                          {r.name}
                          {r.ok ? " ✓" : " ✗"}{" "}
                        </span>
                      ))}
                      {p.note && <span className="block text-slate-500">“{p.note}”</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <MessageSquareText className="size-4 text-[#166534]" aria-hidden /> ตอบกลับ: ตามแผนไหม + เพิ่มเติม
            </h2>
            <form onSubmit={submitReply} className="mt-3 space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="ผล">
                {(Object.keys(REPLY_LABEL) as ReplyStatus[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={status === k}
                    onClick={() => setStatus(k)}
                    className={clsx("rounded-lg border px-2 py-2 text-xs font-semibold", status === k ? clsx("ring-2 ring-inset", STATUS_TONE[k]) : "border-slate-200 bg-white text-slate-600")}
                  >
                    {REPLY_LABEL[k]}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                maxLength={2000}
                className={inputClass}
                placeholder={status === "on_plan" ? "เพิ่มเติม (ไม่บังคับ) เช่น งานนอกแผนที่ทำ ปัญหาที่เจอ" : "ไม่ตามแผนตรงไหน เพราะอะไร จะทำเมื่อไร"}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <FormError message={replyErr} />
              <Button type="submit" className="w-full" pending={replying} disabled={!ready}>
                ส่งคำตอบกลับ
              </Button>
            </form>
            <ul className="mt-4 space-y-2">
              {replies.length === 0 && <li className="text-xs text-slate-400">ยังไม่มีคำตอบกลับในสัปดาห์นี้</li>}
              {replies.map((r) => (
                <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <p className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">{r.userName}</span>
                    <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", STATUS_TONE[r.status])}>{REPLY_LABEL[r.status]}</span>
                  </p>
                  {r.note && <p className="mt-1 whitespace-pre-line text-slate-700">{r.note}</p>}
                  <p className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    {time(r.createdAt)}
                    {(r.userId === userId || canManage) && (
                      <button
                        type="button"
                        aria-label="ลบคำตอบนี้"
                        className="rounded p-1 hover:bg-white hover:text-rose-600"
                        onClick={async () => {
                          const res = await deleteWeekReply(r.id);
                          if (res.ok) router.refresh();
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <Modal
        open={reporting !== null}
        onClose={() => setReporting(null)}
        title={reporting?.[0] ? `รายงานผล: ${reporting[0].template.name}` : "รายงานงานนอกแผน"}
        description={reporting?.length ? "เทียบกับแผน · วาดพื้นที่ที่ทำบนแผนที่ · แนบรูป · ผูกบิลค่าใช้จ่าย" : "งานที่ทำที่ไม่อยู่ในแผน"}
        size="lg"
      >
        {reporting && (
          <TaskReportForm
            key={reporting.map((r) => r.key).join(",") || "extra"}
            tasks={reporting}
            today={today}
            subPlots={data.subPlots.filter((s) => writable.has(s.plantId))}
            plants={plants}
            onDone={(m) => {
              setReporting(null);
              setNotice(m);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-bold" style={{ color: tone }}>
        {value}
      </p>
      <p className="text-xs text-slate-500">{sub}</p>
    </div>
  );
}
