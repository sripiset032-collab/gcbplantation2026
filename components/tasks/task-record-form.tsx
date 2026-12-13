"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Trash2 } from "lucide-react";
import { deleteTaskLog, recordTasks, type TaskRecordInput } from "@/app/(app)/tasks/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { cycleWord, type ScheduledTask, type TaskKind } from "@/lib/crop-tasks";
import { formatThaiShortDate } from "@/lib/format";
import { windowLabel } from "@/components/tasks/task-ui";

export const QUESTION: Partial<Record<TaskKind, { label: string; yes: string; no: string }>> = {
  germination: { label: "อัตราการงอกผ่านหรือไม่", yes: "ผ่าน", no: "ไม่ผ่าน (ต้องปลูกซ่อม)" },
  replant: { label: "ได้ทำการปลูกซ่อมหรือไม่", yes: "ปลูกซ่อมแล้ว", no: "ไม่ได้ปลูกซ่อม" },
  weed: { label: "มีวัชพืชต้องกำจัดหรือไม่", yes: "มี ต้องกำจัด", no: "ไม่มี" },
  fertilizer: { label: "มีการใส่ปุ๋ยหรือไม่", yes: "ใส่ปุ๋ยแล้ว", no: "ไม่ได้ใส่" },
};

const numStr = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

/**
 * Records one task for the given sub-plots. `tasks` all share the same template.
 * With a single task that already has a log, the form edits that log.
 */
export function TaskRecordForm({
  tasks,
  today,
  canDelete,
  onDone,
}: {
  tasks: ScheduledTask[];
  today: string;
  canDelete: boolean;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const first = tasks[0];
  const kind = first.template.kind;
  const existing = tasks.length === 1 ? first.log : null;
  const q = QUESTION[kind];

  const [selected, setSelected] = useState<Set<string>>(() => new Set(tasks.map((t) => t.subPlot.id)));
  const [form, setForm] = useState<Omit<TaskRecordInput, "template_code" | "sub_plot_ids">>({
    done_date: existing?.doneDate ?? today,
    hours: numStr(existing?.hours),
    answer: existing ? (existing.answer === true ? "yes" : existing.answer === false ? "no" : "") : "",
    amount_kg: numStr(existing?.amountKg),
    stem_diameter_cm: numStr(existing?.stemDiameterCm),
    stem_height_cm: numStr(existing?.stemHeightCm),
    stems_per_clump: numStr(existing?.stemsPerClump),
    note: existing?.note ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const selectedArea = useMemo(
    () => tasks.filter((t) => selected.has(t.subPlot.id)).reduce((s, t) => s + t.subPlot.areaRai, 0),
    [tasks, selected],
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save(skip: boolean) {
    setError(null);
    start(async () => {
      const r = await recordTasks({ ...form, skip, template_code: first.template.code, sub_plot_ids: [...selected] });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone(`${skip ? "ข้าม" : "บันทึก"} "${first.template.name}" แล้ว ${r.saved ?? selected.size} แปลง${r.note ? ` · ${r.note}` : ""}`);
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    save(false);
  }

  function remove() {
    if (!existing) return;
    setError(null);
    start(async () => {
      const r = await deleteTaskLog(existing.id);
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone(`ลบบันทึก "${first.template.name}" แล้ว`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        วันที่ {first.template.dayOffset} {cycleWord(first.cycleKind)} · ครบกำหนด {formatThaiShortDate(first.dueDate)} · ช่วงที่ทำได้{" "}
        {windowLabel(first)}
      </p>

      {tasks.length > 1 ? (
        <fieldset className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <legend className="text-sm font-medium text-slate-700">
              แปลงที่ทำแล้ว <span className="text-slate-500">({selected.size}/{tasks.length} แปลง · {selectedArea.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่)</span>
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
                  {t.log && <span className="text-[10px] text-emerald-700">(แก้ไข)</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-slate-700">
          แปลง <span className="font-semibold">{first.subPlot.name}</span> · {first.subPlot.source} ·{" "}
          {first.subPlot.areaRai.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={kind === "replant" ? "วันที่ปลูกซ่อม" : kind === "fertilizer" ? "วันที่ใส่ปุ๋ย" : "วันที่ทำ"} htmlFor="task-date" required>
          <input id="task-date" type="date" max={today} className={inputClass} value={form.done_date} onChange={set("done_date")} required />
        </Field>

        {kind === "water" && (
          <Field label="ระยะเวลาการให้น้ำ (ชั่วโมง)" htmlFor="task-hours" required>
            <input id="task-hours" type="number" inputMode="decimal" step="0.25" min="0" max="48" className={inputClass} value={form.hours} onChange={set("hours")} placeholder="เช่น 2" required />
          </Field>
        )}
      </div>

      {q && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">
            {q.label}
            <span className="ml-0.5 text-rose-600">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {(["yes", "no"] as const).map((v) => (
              <label
                key={v}
                className={clsx(
                  "flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition",
                  form.answer === v
                    ? v === "yes"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                      : "border-rose-500 bg-rose-50 text-rose-800"
                    : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50",
                )}
              >
                <input type="radio" name="task-answer" value={v} className="sr-only" checked={form.answer === v} onChange={() => setForm((f) => ({ ...f, answer: v }))} />
                {v === "yes" ? q.yes : q.no}
              </label>
            ))}
          </div>
          {kind === "germination" && form.answer === "no" && (
            <p className="text-xs text-rose-700">ระบบจะเพิ่มงาน &quot;ปลูกซ่อม&quot; (วันที่ 37 หลังปลูก) ให้แปลงนี้อัตโนมัติ</p>
          )}
        </fieldset>
      )}

      {kind === "fertilizer" && form.answer === "yes" && (
        <Field label="ปริมาณปุ๋ยที่ใส่ (กิโลกรัม รวมทั้งแปลง)" htmlFor="task-kg" hint="สูตรปุ๋ยใส่ในหมายเหตุได้ เช่น ยูเรีย 46-0-0">
          <input id="task-kg" type="number" inputMode="decimal" step="0.01" min="0" className={inputClass} value={form.amount_kg} onChange={set("amount_kg")} />
        </Field>
      )}

      {kind === "harvest_check" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="ขนาดลำต้น (ซม.)" htmlFor="task-dia">
            <input id="task-dia" type="number" inputMode="decimal" step="0.01" min="0" className={inputClass} value={form.stem_diameter_cm} onChange={set("stem_diameter_cm")} />
          </Field>
          <Field label="ความสูงของลำต้น (ซม.)" htmlFor="task-height">
            <input id="task-height" type="number" inputMode="decimal" step="0.1" min="0" className={inputClass} value={form.stem_height_cm} onChange={set("stem_height_cm")} />
          </Field>
          <Field label="จำนวนเฉลี่ยลำต้นต่อกอ" htmlFor="task-stems">
            <input id="task-stems" type="number" inputMode="decimal" step="0.1" min="0" className={inputClass} value={form.stems_per_clump} onChange={set("stems_per_clump")} />
          </Field>
        </div>
      )}

      <Field label="หมายเหตุ" htmlFor="task-note">
        <textarea id="task-note" rows={2} maxLength={500} className={inputClass} value={form.note} onChange={set("note")} />
      </Field>

      {existing?.skipped && <p className="text-xs text-slate-500">งานนี้ถูกทำเครื่องหมาย &quot;ข้าม&quot; ไว้ บันทึกผลจริงทับได้เลย</p>}
      {existing?.creatorName && (
        <p className="text-xs text-slate-500">บันทึกโดย {existing.creatorName}</p>
      )}

      <FormError message={error} />

      <FormActions>
        {existing && canDelete && (
          <Button
            type="button"
            variant={confirmDelete ? "danger" : "ghost"}
            className="sm:mr-auto"
            disabled={pending}
            onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))}
          >
            <Trash2 className="size-4" aria-hidden /> {confirmDelete ? "ยืนยันลบบันทึกนี้" : "ลบบันทึก"}
          </Button>
        )}
        {!existing && (
          <Button type="button" variant="ghost" className={canDelete ? "" : "sm:mr-auto"} disabled={pending || selected.size === 0} onClick={() => save(true)} title="ไม่ต้องทำงานนี้ในรอบนี้">
            ข้ามงานนี้
          </Button>
        )}
        <Button type="submit" pending={pending} disabled={selected.size === 0}>
          {existing ? "บันทึกการแก้ไข" : tasks.length > 1 ? `บันทึก ${selected.size} แปลง` : "บันทึกว่าทำแล้ว"}
        </Button>
      </FormActions>
    </form>
  );
}
