"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Repeat } from "lucide-react";
import { setRepeatAfterCut } from "@/app/(app)/tasks/actions";
import { FormError } from "@/components/ui/form";
import type { TaskTemplate } from "@/lib/crop-tasks";

/** Owner: tick which tasks come back after each harvest cut. */
export function CutTaskSettings({ templates, onSaved }: { templates: TaskTemplate[]; onSaved: (m: string) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = templates.filter((t) => !t.dependsOn && t.kind !== "germination");
  const on = list.filter((t) => t.repeatAfterCut);

  function toggle(t: TaskTemplate) {
    setError(null);
    setBusy(t.code);
    start(async () => {
      const r = await setRepeatAfterCut(t.code, !t.repeatAfterCut);
      setBusy(null);
      if (!r.ok) return setError(r.error);
      router.refresh();
      onSaved(`${t.repeatAfterCut ? "เอาออก" : "เพิ่ม"} "${t.name}" ${t.repeatAfterCut ? "จาก" : "ใน"}งานที่วนหลังตัดแล้ว`);
    });
  }

  return (
    <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:px-5">
        <span className="flex items-center gap-2 font-semibold text-slate-900">
          <Repeat className="size-5 text-orange-600" aria-hidden /> งานที่วนหลังตัด
        </span>
        <span className="text-right text-sm text-slate-500">
          {on.length ? on.map((t) => t.name.replace("รดน้ำครั้งที่ ", "รดน้ำ ")).join(", ") : "ยังไม่ได้เลือก"}
          <span className="ml-2 text-emerald-700 group-open:hidden">แก้ไข</span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-4 sm:px-5">
        <p className="text-sm text-slate-600">
          เมื่อกด “บันทึกการตัด” ปฏิทินจะเริ่มรอบใหม่จากวันตัด และขึ้นเฉพาะงานที่ติ๊กไว้ โดยนับวันเท่าเดิม (เช่น รดน้ำครั้งที่ 3 = วันที่ 5 หลังตัด)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {list.map((t) => (
            <label
              key={t.code}
              className={clsx(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition",
                t.repeatAfterCut ? "border-orange-500 bg-orange-50 text-orange-900" : "border-slate-200 bg-white text-slate-600",
                pending && busy === t.code && "opacity-50",
              )}
            >
              <input type="checkbox" className="size-3.5 accent-orange-600" checked={t.repeatAfterCut} disabled={pending} onChange={() => toggle(t)} />
              {t.name} <span className="font-normal text-slate-400">· วันที่ {t.dayOffset}</span>
            </label>
          ))}
        </div>
        <FormError message={error} />
      </div>
    </details>
  );
}
