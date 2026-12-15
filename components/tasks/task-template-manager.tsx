"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Pencil, Plus, Settings2 } from "lucide-react";
import { saveTaskTemplate, type TemplateInput } from "@/app/(app)/tasks/actions";
import { Button, FormError, inputClass } from "@/components/ui/form";
import { KindIcon } from "@/components/tasks/task-ui";
import { PLAN_TYPES, planTypeOf, type AppliesTo, type TaskKind, type TaskTemplate } from "@/lib/crop-tasks";

const APPLIES: { id: AppliesTo; label: string }[] = [
  { id: "plant", label: "วันปลูก" },
  { id: "cut", label: "วันตัดวันสุดท้าย (ตัดครบแปลง)" },
  { id: "cut_first", label: "วันแรกที่เริ่มตัด" },
  { id: "both", label: "วันปลูก + วันตัด" },
  { id: "new", label: "วันแผนปลูกใหม่" },
];

const KIND_OPTIONS: { kind: TaskKind; label: string }[] = [
  { kind: "water", label: "ให้น้ำ" },
  { kind: "stump", label: "เจียนตอ" },
  { kind: "cut", label: "ตัด" },
  { kind: "harvest_check", label: "ตรวจก่อนตัด" },
  { kind: "fertilizer", label: "ให้ปุ๋ย" },
  { kind: "germination", label: "ตรวจงอก" },
  { kind: "replant", label: "ปลูกซ่อม" },
  { kind: "planting", label: "ปลูกใหม่" },
  { kind: "weed", label: "วัชพืช" },
  { kind: "other", label: "อื่นๆ" },
];

const blank: TemplateInput = { code: "", name: "", kind: "water", applies_to: "plant", day_offset: 0, days_before: 2, days_after: 2, active: true };

/** Owner: every calendar task by plan type — name, counted from, day and window — editable and extendable. */
export function TaskTemplateManager({ templates, onSaved }: { templates: TaskTemplate[]; onSaved: (m: string) => void }) {
  const router = useRouter();
  const [edit, setEdit] = useState<TemplateInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    if (!edit) return;
    setError(null);
    start(async () => {
      const r = await saveTaskTemplate(edit);
      if (!r.ok) return setError(r.error);
      setEdit(null);
      router.refresh();
      onSaved(`บันทึกงาน "${edit.name}" แล้ว ปฏิทินคำนวณใหม่ให้ทุกแปลง`);
    });
  }

  const num = (k: "day_offset" | "days_before" | "days_after") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit((x) => (x ? { ...x, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) } : x));

  const editor = edit && (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr]">
        <input aria-label="ชื่องาน" className={inputClass} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="ชื่องาน เช่น เจียนตอหลังตัด" />
        <select aria-label="ประเภทงาน" className={inputClass} value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as TaskKind })}>
          {KIND_OPTIONS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
        <select aria-label="นับจาก" className={inputClass} value={edit.applies_to} onChange={(e) => setEdit({ ...edit, applies_to: e.target.value as AppliesTo })}>
          {APPLIES.map((a) => (
            <option key={a.id} value={a.id}>
              นับจาก{a.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1.5">
          วันที่
          <input type="number" min="0" className={clsx(inputClass, "w-20 py-1.5")} value={edit.day_offset} onChange={num("day_offset")} />
        </label>
        <label className="flex items-center gap-1.5">
          ทำก่อนได้
          <input type="number" min="0" className={clsx(inputClass, "w-16 py-1.5")} value={edit.days_before} onChange={num("days_before")} />
          วัน
        </label>
        <label className="flex items-center gap-1.5">
          ทำหลังได้
          <input type="number" min="0" className={clsx(inputClass, "w-16 py-1.5")} value={edit.days_after} onChange={num("days_after")} />
          วัน
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" className="size-4 accent-emerald-700" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
          ใช้งาน
        </label>
        <span className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={() => setEdit(null)} disabled={pending}>
            ยกเลิก
          </Button>
          <Button type="button" pending={pending} onClick={save}>
            บันทึก
          </Button>
        </span>
      </div>
      <FormError message={error} />
    </div>
  );

  return (
    <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:px-5">
        <span className="flex items-center gap-2 font-semibold text-slate-900">
          <Settings2 className="size-5 text-emerald-700" aria-hidden /> ตั้งค่าแผนงาน
        </span>
        <span className="text-sm text-slate-500">
          {templates.filter((t) => t.active).length} งาน · 6 ประเภทแผน <span className="ml-2 text-emerald-700 group-open:hidden">แก้ไข</span>
        </span>
      </summary>
      <div className="space-y-4 border-t border-slate-100 p-4 sm:px-5">
        <p className="text-sm text-slate-600">
          แต่ละงานนับวันจาก <b>วันปลูก</b>, <b>วันตัด</b> (รอบหลังตัด) หรือ <b>วันแผนปลูกใหม่</b> · “ทำก่อน/หลังได้” คือช่วงที่ยังไม่นับว่าเลยกำหนด · แก้แล้วปฏิทินทุกแปลงคำนวณใหม่ทันที
        </p>
        {PLAN_TYPES.map((p) => {
          const list = templates.filter((t) => planTypeOf(t.kind) === p.id).sort((a, b) => a.dayOffset - b.dayOffset || a.sortOrder - b.sortOrder);
          if (!list.length) return null;
          return (
            <section key={p.id}>
              <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <KindIcon kind={p.kinds[0]} className="size-6 rounded-md [&_svg]:size-3.5" /> {p.label}
              </h3>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {list.map((t) =>
                  edit?.code === t.code ? (
                    <li key={t.code} className="p-2">
                      {editor}
                    </li>
                  ) : (
                    <li key={t.code} className={clsx("flex items-center gap-2 px-3 py-2 text-sm", !t.active && "opacity-50")}>
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{t.name}</span>
                      <span className="hidden text-xs text-slate-500 sm:inline">นับจาก{APPLIES.find((a) => a.id === t.appliesTo)?.label}</span>
                      <span className="w-28 text-right text-xs text-slate-600">
                        วันที่ {t.dayOffset}
                        {t.daysBefore || t.daysAfter ? ` (−${t.daysBefore}/+${t.daysAfter})` : ""}
                      </span>
                      {!t.active && <span className="text-xs text-slate-500">ปิดอยู่</span>}
                      <button
                        type="button"
                        aria-label={`แก้ ${t.name}`}
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-emerald-700"
                        onClick={() => {
                          setError(null);
                          setEdit({
                            code: t.code,
                            name: t.name,
                            kind: t.kind,
                            applies_to: t.appliesTo,
                            day_offset: t.dayOffset,
                            days_before: t.daysBefore,
                            days_after: t.daysAfter,
                            active: t.active,
                          });
                        }}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </button>
                    </li>
                  ),
                )}
              </ul>
            </section>
          );
        })}
        {edit && !edit.code ? (
          editor
        ) : (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
            onClick={() => {
              setError(null);
              setEdit({ ...blank });
            }}
          >
            <Plus className="size-4" aria-hidden /> เพิ่มงาน / ประเภทแผน
          </button>
        )}
      </div>
    </details>
  );
}
