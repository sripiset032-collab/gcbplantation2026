"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Mail, UserX } from "lucide-react";
import { assignTasks } from "@/app/(app)/tasks/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { windowLabel } from "@/components/tasks/task-ui";
import { cycleWord, type ScheduledTask, workArea } from "@/lib/crop-tasks";
import { formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";

export interface AssignablePerson {
  id: string;
  name: string;
  role: Role;
  plantId: string | null;
  email: string;
}

const ROLE_LABEL: Record<Role, string> = { owner: "ผู้บริหาร", admin: "ผู้ดูแลระบบ", staff: "พนักงาน" };

/** Assign one task (same template) on one or many sub-plots to a user, and email them. */
export function TaskAssignForm({
  tasks,
  people,
  onDone,
}: {
  tasks: ScheduledTask[];
  people: AssignablePerson[];
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const first = tasks[0];
  const current = tasks.find((t) => t.assignment)?.assignment ?? null;
  const [selected, setSelected] = useState<Set<string>>(() => new Set(tasks.map((t) => t.subPlot.id)));
  const [assignee, setAssignee] = useState(current?.assigneeId ?? "");
  const [note, setNote] = useState(current?.note ?? "");
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // People responsible for these plants first (staff of another plant still selectable).
  const plantIds = useMemo(() => new Set(tasks.map((t) => t.subPlot.plantId)), [tasks]);
  const sorted = useMemo(
    () =>
      [...people].sort(
        (a, b) => Number(b.plantId !== null && plantIds.has(b.plantId)) - Number(a.plantId !== null && plantIds.has(a.plantId)) || a.name.localeCompare(b.name, "th"),
      ),
    [people, plantIds],
  );
  const person = people.find((p) => p.id === assignee) ?? null;
  const area = tasks.filter((t) => selected.has(t.subPlot.id)).reduce((s, t) => s + workArea(t.subPlot), 0);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save(cancel: boolean) {
    setError(null);
    if (!cancel && !assignee) return setError("กรุณาเลือกผู้รับผิดชอบ");
    start(async () => {
      const r = await assignTasks({
        template_code: first.template.code,
        sub_plot_ids: [...selected],
        assignee_id: cancel ? "" : assignee,
        note,
        notify: !cancel && notify,
      });
      if (!r.ok) return setError(r.error);
      router.refresh();
      if (cancel) return onDone(`ยกเลิกการมอบหมาย "${first.template.name}" แล้ว ${r.saved} แปลง`);
      const who = person?.name ?? "";
      const mail = r.emailed ? ` · ส่งอีเมลแจ้งไปที่ ${r.emailed} แล้ว` : r.emailError ? ` · แต่ส่งอีเมลไม่สำเร็จ: ${r.emailError}` : "";
      onDone(`มอบหมาย "${first.template.name}" ${r.saved} แปลงให้ ${who} แล้ว${mail}`);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
      className="space-y-5"
    >
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        วันที่ {first.template.dayOffset} {cycleWord(first.cycleKind)} · ครบกำหนด {formatThaiShortDate(first.dueDate)} · ช่วงที่ทำได้{" "}
        {windowLabel(first)}
      </p>

      {tasks.length > 1 ? (
        <fieldset className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <legend className="text-sm font-medium text-slate-700">
              แปลงที่มอบหมาย{" "}
              <span className="text-slate-500">
                ({selected.size}/{tasks.length} แปลง · {area.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่)
              </span>
            </legend>
            <div className="flex gap-1 text-xs">
              <button type="button" className="rounded px-2 py-1 text-emerald-700 hover:bg-emerald-50" onClick={() => setSelected(new Set(tasks.map((t) => t.subPlot.id)))}>
                เลือกทั้งหมด
              </button>
              <button type="button" className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100" onClick={() => setSelected(new Set())}>
                ล้าง
              </button>
            </div>
          </div>
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {tasks.map((t) => {
              const on = selected.has(t.subPlot.id);
              return (
                <label
                  key={t.subPlot.id}
                  className={clsx(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition",
                    on ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-500",
                  )}
                >
                  <input type="checkbox" className="size-3.5 accent-emerald-700" checked={on} onChange={() => toggle(t.subPlot.id)} />
                  {t.subPlot.name}
                  {t.assignment && <span className="text-[10px] text-sky-700">({t.assignment.assigneeName})</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-slate-700">
          แปลง <span className="font-semibold">{first.subPlot.name}</span> · {first.subPlot.source} ·{" "}
          {workArea(first.subPlot).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่
        </p>
      )}

      <Field label="ผู้รับผิดชอบ" htmlFor="assign-user" required hint={person ? (person.email ? `อีเมล: ${person.email}` : "ไม่พบอีเมลของผู้ใช้นี้") : undefined}>
        <select id="assign-user" className={inputClass} value={assignee} onChange={(e) => setAssignee(e.target.value)} required>
          <option value="">เลือกผู้ใช้…</option>
          {sorted.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {ROLE_LABEL[p.role]}
              {p.plantId !== null && plantIds.has(p.plantId) ? " · ดูแล Plant นี้" : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field label="ข้อความถึงผู้รับผิดชอบ" htmlFor="assign-note" hint="จะแสดงในอีเมล และในปฏิทินงาน">
        <textarea id="assign-note" rows={2} maxLength={500} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ใช้ปั๊มตัวใหม่ รดให้ครบ 2 ชม." />
      </Field>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-sm text-emerald-900">
        <input type="checkbox" className="mt-0.5 size-4 accent-emerald-700" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <span>
          <span className="flex items-center gap-1.5 font-medium">
            <Mail className="size-4" aria-hidden /> ส่งอีเมลแจ้งผู้รับผิดชอบ
          </span>
          <span className="text-xs text-emerald-800/80">ระบุงาน แปลง วันครบกำหนด และปุ่มเปิดแอปไปที่ “งานของฉัน”</span>
        </span>
      </label>

      {current?.notifyError && <p className="text-xs text-rose-700">ส่งอีเมลครั้งก่อนไม่สำเร็จ: {current.notifyError}</p>}

      <FormError message={error} />

      <FormActions>
        {current && (
          <Button type="button" variant="ghost" className="sm:mr-auto" disabled={pending || selected.size === 0} onClick={() => save(true)}>
            <UserX className="size-4" aria-hidden /> ยกเลิกการมอบหมาย
          </Button>
        )}
        <Button type="submit" pending={pending} disabled={selected.size === 0}>
          {notify ? "มอบหมาย + ส่งอีเมล" : "มอบหมาย"}
        </Button>
      </FormActions>
    </form>
  );
}
