"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight, LoaderCircle, MessageCircle, Plus, Send, Trash2 } from "lucide-react";
import { saveDayPlan } from "@/app/(app)/tasks/day-actions";
import { inputClass } from "@/components/ui/form";
import { PLAN_COLOR } from "@/components/tasks/smart-views";
import { addDays, PLAN_TYPES, planTypeOf, workArea, type ScheduledTask } from "@/lib/crop-tasks";
import { dayLabel, extraPeople, QTY_UNITS, type DayExtra, type DayPlanRow } from "@/lib/day-plan";

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

interface Person {
  id: string;
  name: string;
  hasEmail: boolean;
}

type ExtraRow = Omit<DayExtra, "assignee_name" | "assignee_names"> & { qtyStr: string };

/** Step 66: tillage jobs exist only in the daily plan (they are not calendar task types), listed before อื่นๆ. */
const DAY_TYPES: { id: string; short: string }[] = [
  ...PLAN_TYPES.filter((p) => p.id !== "other"),
  { id: "disc3", short: "ไถผาน 3" },
  { id: "disc7", short: "ไถผาน 7" },
  { id: "rotary", short: "Rotary" },
  ...PLAN_TYPES.filter((p) => p.id === "other"),
];

/** default task name per plan type */
const TYPE_NAME: Record<string, string> = {
  water: "ให้น้ำ",
  stump: "เจียนตอ",
  cut: "ตัดหญ้า",
  fertilizer: "ให้ปุ๋ย",
  replant: "ปลูกซ่อม",
  planting: "ปลูกใหม่",
  disc3: "ไถผาน 3",
  disc7: "ไถผาน 7",
  rotary: "Rotary",
  other: "",
};
const TYPE_UNIT: Record<string, string> = { cut: "ตัน", water: "ไร่", stump: "ไร่", fertilizer: "ไร่", replant: "ไร่", planting: "ไร่", disc3: "ไร่", disc7: "ไร่", rotary: "ไร่", other: "" };

let seq = 0;
const newExtra = (plantId: string): ExtraRow => ({
  id: `x${Date.now()}${seq++}`,
  plan_type: "cut",
  task_name: "ตัดหญ้า",
  plant_id: plantId,
  sub_plot_id: "",
  assignee_id: "",
  assignee_ids: [],
  team: "",
  qty: null,
  qtyStr: "",
  unit: "ตัน",
  note: "",
});

export function DayPlanView({
  date,
  today,
  tasks,
  subPlots,
  plants,
  people,
  plan,
  ready,
  plotsWithDates,
  plotsTotal,
  lineGroup,
}: {
  date: string;
  today: string;
  tasks: ScheduledTask[];
  subPlots: { id: string; plantId: string; name: string; source: string }[];
  plants: { id: string; name: string }[];
  people: Person[];
  plan: DayPlanRow | null;
  ready: boolean;
  plotsWithDates: number;
  plotsTotal: number;
  /** linked LINE group name; null = not linked */
  lineGroup: string | null;
}) {
  const router = useRouter();
  // one line per task + source (plots of the same task go to one person)
  const groups = (() => {
    const m = new Map<string, ScheduledTask[]>();
    for (const t of tasks) m.set(`${t.template.code}|${t.subPlot.source}|${t.cycleStart}`, [...(m.get(`${t.template.code}|${t.subPlot.source}|${t.cycleStart}`) ?? []), t]);
    return [...m.entries()].sort((a, b) => Number(b[1][0].status === "overdue") - Number(a[1][0].status === "overdue") || a[1][0].windowEnd.localeCompare(b[1][0].windowEnd));
  })();
  const [who, setWho] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {};
    for (const [k, list] of groups) {
      const ids = new Set(list.map((t) => t.assignment?.assigneeId ?? ""));
      o[k] = ids.size === 1 ? [...ids][0] : "";
    }
    return o;
  });
  const [extras, setExtras] = useState<ExtraRow[]>(() => (plan?.extras.length ? plan.extras.map((e) => ({
          id: e.id,
          plan_type: e.plan_type ?? "other",
          task_name: e.task_name,
          plant_id: e.plant_id,
          sub_plot_id: e.sub_plot_id,
          assignee_id: e.assignee_id,
          assignee_ids: extraPeople(e),
          team: e.team ?? "",
          qty: e.qty ?? null,
          qtyStr: e.qty === null || e.qty === undefined ? "" : String(e.qty),
          unit: e.unit ?? "",
          note: e.note,
        })) : [newExtra(plants[0]?.id ?? "")]));
  const [note, setNote] = useState(plan?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [withLine, setWithLine] = useState(true);
  const [pending, start] = useTransition();

  const go = (d: string) => router.push(`/tasks/day?date=${d}`);
  const setAll = (id: string) => setWho((w) => Object.fromEntries(Object.keys(w).map((k) => [k, id])));
  const setExtra = (id: string, patch: Partial<ExtraRow>) => setExtras((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const chosen = Object.values(who).filter(Boolean).length + extras.filter((e) => e.task_name.trim() && e.assignee_ids?.length).length;

  function submit(send: boolean, line: boolean) {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await saveDayPlan({
        date,
        note,
        send,
        line,
        assign: groups.flatMap(([k, list]) => list.map((t) => ({ key: t.key, assignee_id: who[k] ?? "" }))),
        extras: extras
          .filter((e) => e.task_name.trim() && (e.assignee_ids?.length || e.qtyStr.trim() || e.sub_plot_id || e.team?.trim()))
          .map(({ qtyStr, ...e }) => ({ ...e, qty: qtyStr.trim() ? Number(qtyStr.replace(/,/g, "")) : null })),
      });
      if (!r.ok) return setError(r.error);
      router.refresh();
      if (r.lineError) setError(`${send ? "ส่งอีเมลแล้ว แต่" : "บันทึกแผนแล้ว แต่"}ส่ง LINE ไม่ได้: ${r.lineError}`);
      setNotice(
        send
          ? `ส่งแผน${dayLabel(date)}แล้ว ${r.sent ?? 0} คน${r.failed?.length ? ` · ส่งไม่ได้: ${r.failed.join(", ")}` : ""}${r.unassigned ? ` · ยังไม่มีคนรับ ${r.unassigned} งาน` : ""}${r.lineNote ? ` · ${r.lineNote}` : ""}`
          : r.lineNote
            ? `บันทึกแผนและ${r.lineNote} (ไม่ได้ส่งอีเมล)`
            : "บันทึกแผนแล้ว (ยังไม่ได้ส่งให้ทีม)",
      );
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-12">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-500">แผนรายวัน · เลือกคนทำแต่ละงาน แล้วกดส่งให้ทีม</p>
          <h1 className="text-2xl font-bold text-slate-900">{dayLabel(date)}</h1>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="วันก่อนหน้า" onClick={() => go(addDays(date, -1))} className="rounded-lg border border-slate-200 bg-white p-2">
            <ChevronLeft className="size-4" />
          </button>
          <input type="date" aria-label="เลือกวัน" className={clsx(inputClass, "w-auto py-1.5")} value={date} onChange={(e) => e.target.value && go(e.target.value)} />
          <button type="button" aria-label="วันถัดไป" onClick={() => go(addDays(date, 1))} className="rounded-lg border border-slate-200 bg-white p-2">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={`/tasks?view=calendar`} className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-slate-700">
          <CalendarDays className="size-4" aria-hidden /> ดูในปฏิทิน
        </Link>
        {date !== addDays(today, 1) && (
          <button type="button" onClick={() => go(addDays(today, 1))} className="rounded-full border border-slate-300 bg-white px-3 py-1 text-slate-700">
            พรุ่งนี้
          </button>
        )}
        {plan?.recipients.length ? (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800">
            ส่งแล้ว {plan.recipients.filter((r) => r.ok).length} คน ·{" "}
            {new Intl.DateTimeFormat("th-TH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(plan.sentAt))}
          </span>
        ) : null}
      </div>

      {!ready && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">ยังไม่ได้รัน SQL ขั้นที่ 41 (step41-day-plan.sql) ใน Supabase จึงยังบันทึก/ส่งแผนไม่ได้</p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold text-slate-900">1. มอบหมายงานตามพื้นที่</h2>
        <p className="text-sm text-slate-500">เช่น วันที่ 16 ตัดหญ้าแปลง A1-3 จำนวน 25 ตัน มอบหมายคุณพงศกรและทีม · ผู้รับงานตอบกลับได้ในหน้า “งานวันนี้” และขึ้นใน PDF รายงานประจำวัน</p>
        <div className="mt-3 space-y-3">
          {extras.map((e, n) => (
            <div key={e.id} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3" style={{ borderLeft: `5px solid ${(PLAN_COLOR[e.plan_type ?? "other"] ?? PLAN_COLOR.other).bar}` }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-700">งานที่ {n + 1}</span>
                <button type="button" aria-label="ลบงานนี้" onClick={() => setExtras((xs) => xs.filter((x) => x.id !== e.id))} className="rounded-lg p-1 text-slate-400 hover:text-red-600">
                  <Trash2 className="size-4" />
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                <select
                  aria-label="ประเภทงาน"
                  className={inputClass}
                  value={e.plan_type ?? "other"}
                  onChange={(ev) => {
                    const t = ev.target.value;
                    const auto = Object.values(TYPE_NAME).includes(e.task_name) || !e.task_name;
                    setExtra(e.id, { plan_type: t, ...(auto ? { task_name: TYPE_NAME[t] ?? "" } : {}), ...(e.qtyStr ? {} : { unit: TYPE_UNIT[t] ?? "" }) });
                  }}
                >
                  {DAY_TYPES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.short}
                    </option>
                  ))}
                </select>
                <input className={inputClass} placeholder="ทำอะไร เช่น ตัดหญ้า, ติดตามการทำแปลง" value={e.task_name} maxLength={120} onChange={(ev) => setExtra(e.id, { task_name: ev.target.value })} />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <select aria-label="Plant" className={inputClass} value={e.plant_id} onChange={(ev) => setExtra(e.id, { plant_id: ev.target.value, sub_plot_id: "" })}>
                  {plants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select aria-label="แปลง" className={inputClass} value={e.sub_plot_id} onChange={(ev) => setExtra(e.id, { sub_plot_id: ev.target.value })}>
                  <option value="">ทั้งพื้นที่ / ไม่ระบุแปลง</option>
                  {subPlots
                    .filter((s) => s.plantId === e.plant_id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        แปลง {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-sm text-slate-600">จำนวน</span>
                <input type="number" inputMode="decimal" min="0" step="0.5" className={inputClass} placeholder="เช่น 25" value={e.qtyStr} onChange={(ev) => setExtra(e.id, { qtyStr: ev.target.value })} />
                <select aria-label="หน่วย" className={clsx(inputClass, "w-28")} value={e.unit ?? ""} onChange={(ev) => setExtra(e.id, { unit: ev.target.value })}>
                  <option value="">หน่วย</option>
                  {QTY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <p className="mb-1 text-sm text-slate-600">มอบหมายให้ (เลือกได้หลายคน)</p>
                <div className="flex flex-wrap gap-1.5">
                  {people.map((p) => {
                    const on = e.assignee_ids?.includes(p.id) ?? false;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setExtra(e.id, { assignee_ids: on ? (e.assignee_ids ?? []).filter((x) => x !== p.id) : [...(e.assignee_ids ?? []), p.id] })}
                        className={clsx("rounded-full border px-3 py-1 text-sm", on ? "border-[#166534] bg-[#166534] font-semibold text-white" : "border-slate-300 bg-white text-slate-700")}
                      >
                        {on ? "✓ " : ""}
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input className={inputClass} placeholder="ทีม / ผู้รับเหมา เช่น ทีมตัด 5 คน (ถ้ามี)" value={e.team ?? ""} maxLength={120} onChange={(ev) => setExtra(e.id, { team: ev.target.value })} />
                <input className={inputClass} placeholder="หมายเหตุ (ถ้ามี)" value={e.note} maxLength={300} onChange={(ev) => setExtra(e.id, { note: ev.target.value })} />
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setExtras((xs) => [...xs, newExtra(plants[0]?.id ?? "")])}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 py-3 font-semibold text-slate-600 hover:border-emerald-600 hover:text-emerald-700"
          >
            <Plus className="size-4" aria-hidden /> มอบหมายงานพื้นที่
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 font-semibold text-slate-900">2. งานจากปฏิทินอัตโนมัติ ({groups.length})</h2>
          {groups.length > 1 && (
            <div className="w-56">
              <PersonSelect people={people} value="" onChange={(v) => v && setAll(v)} label="ให้คนเดียวทำทุกงาน" />
            </div>
          )}
        </div>
        {groups.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            วันนี้ไม่มีงานที่ระบบคำนวณให้ (คำนวณจากวันปลูก/วันตัด · ตั้งวันแล้ว {plotsWithDates} จาก {plotsTotal} แปลง) · มอบหมายงานเองในข้อ 1 ได้เลย
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {groups.map(([k, list]) => {
              const t = list[0];
              const c = PLAN_COLOR[planTypeOf(t.template.kind)] ?? PLAN_COLOR.other;
              return (
                <li key={k} className="grid gap-2 rounded-xl border border-slate-100 p-3 sm:grid-cols-[1fr_14rem] sm:items-center" style={{ borderLeft: `5px solid ${c.bar}` }}>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {t.template.name}
                      {t.status === "overdue" && <span className="ml-2 text-xs font-bold text-red-600">เลยกำหนด</span>}
                    </p>
                    <p className="text-sm text-slate-500">
                      {t.subPlot.source} · {list.map((x) => x.subPlot.name).join(", ")} · {rai(list.reduce((s, x) => s + workArea(x.subPlot), 0))} ไร่
                    </p>
                  </div>
                  <PersonSelect people={people} value={who[k] ?? ""} onChange={(v) => setWho((w) => ({ ...w, [k]: v }))} label={`ผู้รับผิดชอบ ${t.template.name}`} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label htmlFor="day-note" className="font-semibold text-slate-900">
          3. ข้อความถึงทีม (ถ้ามี)
        </label>
        <textarea id="day-note" rows={2} className={clsx(inputClass, "mt-2")} placeholder="เช่น เริ่มงาน 07:30 รวมที่โรงเก็บเครื่อง" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <MessageCircle className="size-5 text-[#06c755]" aria-hidden /> 4. แจ้งเข้ากลุ่ม LINE
        </h2>
        {lineGroup ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-5 accent-[#166534]" checked={withLine} onChange={(e) => setWithLine(e.target.checked)} />
              ส่งเข้ากลุ่ม “{lineGroup}” พร้อมอีเมลตอนกดส่งแผนให้ทีม
            </label>
            <button
              type="button"
              disabled={pending || !ready}
              onClick={() => submit(false, true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#06c755] bg-white px-4 py-2 text-sm font-semibold text-[#04833a] disabled:opacity-60"
            >
              <Send className="size-4" aria-hidden /> ส่งเข้า LINE อย่างเดียว
            </button>
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-500">
            ยังไม่ได้เชื่อมกลุ่ม LINE ·{" "}
            <Link href="/settings#line" className="font-medium text-emerald-700 underline">
              ไปตั้งค่า LINE
            </Link>
          </p>
        )}
      </section>

      {error && <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{error}</p>}
      {notice && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {notice}
        </p>
      )}

      <div className="sticky bottom-3 z-10 grid gap-2 rounded-2xl bg-white/90 p-2 shadow-lg backdrop-blur sm:grid-cols-[2fr_1fr]">
        <button type="button" disabled={pending || !ready} onClick={() => submit(true, Boolean(lineGroup) && withLine)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#166534] py-3 font-bold text-white disabled:opacity-60">
          {pending ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Send className="size-5" aria-hidden />} ส่งแผนให้ทีม ({chosen} งาน)
        </button>
        <button type="button" disabled={pending || !ready} onClick={() => submit(false, false)} className="rounded-xl border border-slate-300 bg-white py-3 font-semibold text-slate-700 disabled:opacity-60">
          บันทึกไว้ก่อน
        </button>
      </div>
    </div>
  );
}

function PersonSelect({ people, value, onChange, label }: { people: Person[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <select aria-label={label} className={clsx(inputClass, "py-2", !value && "text-amber-700")} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— ยังไม่เลือกคน —</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
          {p.hasEmail ? "" : " (ไม่มีอีเมล)"}
        </option>
      ))}
    </select>
  );
}
