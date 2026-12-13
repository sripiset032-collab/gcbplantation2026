"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { assignTasks } from "@/app/(app)/tasks/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import type { AssignablePerson } from "@/components/tasks/task-assign-form";
import type { ScheduledTask } from "@/lib/crop-tasks";
import { formatThaiShortDate } from "@/lib/format";

/** Step 35: assign several selected tasks (different templates) to one person in one go. */
export function BulkAssignForm({ tasks, people, onDone }: { tasks: ScheduledTask[]; people: AssignablePerson[]; onDone: (message: string) => void }) {
  const router = useRouter();
  const [assignee, setAssignee] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const byTemplate = useMemo(() => {
    const m = new Map<string, ScheduledTask[]>();
    for (const t of tasks) m.set(t.template.code, [...(m.get(t.template.code) ?? []), t]);
    return [...m.values()];
  }, [tasks]);
  const plantIds = useMemo(() => new Set(tasks.map((t) => t.subPlot.plantId)), [tasks]);
  const sorted = useMemo(
    () => [...people].sort((a, b) => Number(b.plantId !== null && plantIds.has(b.plantId)) - Number(a.plantId !== null && plantIds.has(a.plantId)) || a.name.localeCompare(b.name, "th")),
    [people, plantIds],
  );
  const person = people.find((p) => p.id === assignee) ?? null;

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!assignee) return setError("กรุณาเลือกผู้รับผิดชอบ");
    start(async () => {
      let saved = 0;
      const mailErrors: string[] = [];
      for (const list of byTemplate) {
        const r = await assignTasks({ template_code: list[0].template.code, sub_plot_ids: list.map((t) => t.subPlot.id), assignee_id: assignee, note, notify });
        if (!r.ok) {
          router.refresh();
          return setError(`${list[0].template.name}: ${r.error}${saved ? ` (มอบหมายไปแล้ว ${saved} แปลง)` : ""}`);
        }
        saved += r.saved ?? 0;
        if (r.emailError) mailErrors.push(r.emailError);
      }
      router.refresh();
      onDone(
        `มอบหมาย ${byTemplate.length} งาน ${saved} แปลงให้ ${person?.name ?? ""} แล้ว${notify ? (mailErrors.length ? ` · ส่งอีเมลไม่สำเร็จ: ${mailErrors[0]}` : " · ส่งอีเมลแจ้งแล้ว") : ""}`,
      );
    });
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-2 text-sm">
        {byTemplate.map((list) => (
          <li key={list[0].template.code} className="flex justify-between gap-2">
            <span className="font-medium text-slate-800">{list[0].template.name}</span>
            <span className="truncate text-xs text-slate-500">
              {list.map((t) => t.subPlot.name).join(", ")} · ครบ {formatThaiShortDate(list[0].dueDate)}
            </span>
          </li>
        ))}
      </ul>
      <Field label="ผู้รับผิดชอบ" htmlFor="bulk-user" required hint={person ? (person.email ? `อีเมล: ${person.email}` : "ไม่พบอีเมลของผู้ใช้นี้") : undefined}>
        <select id="bulk-user" className={inputClass} value={assignee} onChange={(e) => setAssignee(e.target.value)} required>
          <option value="">เลือกผู้ใช้…</option>
          {sorted.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.plantId !== null && plantIds.has(p.plantId) ? " · ดูแล Plant นี้" : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label="ข้อความถึงผู้รับผิดชอบ" htmlFor="bulk-note" hint="ใส่ในทุกงานที่เลือก">
        <textarea id="bulk-note" rows={2} maxLength={500} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-sm text-emerald-900">
        <input type="checkbox" className="size-4 accent-emerald-700" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <Mail className="size-4" aria-hidden /> ส่งอีเมลแจ้ง ({byTemplate.length} ฉบับ แยกตามงาน)
      </label>
      <FormError message={error} />
      <FormActions>
        <Button type="submit" pending={pending}>
          มอบหมาย {tasks.length} แปลง
        </Button>
      </FormActions>
    </form>
  );
}
