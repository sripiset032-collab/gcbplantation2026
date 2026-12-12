"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { addFuelPurpose, deleteFuelPurpose, updateFuelPurpose } from "@/app/(app)/settings/fuel-purpose-actions";
import { Card } from "@/components/ui/card";
import { Button, FormError, inputClass } from "@/components/ui/form";
import type { ActionResult } from "@/lib/errors";
import type { FuelPurposeList } from "@/lib/fuel";

const iconBtn =
  "grid size-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-emerald-700";

/** Step 30c: งานที่ใช้น้ำมัน + เลือกว่างานไหนนับหารตัน */
export function FuelPurposeManager({ purposes, canEdit }: { purposes: FuelPurposeList; canEdit: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [forCut, setForCut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editable = canEdit && purposes.managed;

  function run(action: () => Promise<ActionResult>, done: string, after?: () => void) {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await action();
      if (!r.ok) return setError(r.error);
      after?.();
      setNotice(done);
      router.refresh();
    });
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    run(() => addFuelPurpose(n, forCut), `เพิ่มงาน "${n}" แล้ว`, () => {
      setName("");
      setForCut(false);
    });
  }

  return (
    <Card
      title="งานที่ใช้น้ำมัน"
      description='ตัวเลือก "ใช้ทำอะไร" ตอนบันทึกค่าน้ำมันและเบิกน้ำมัน · ติ๊ก "หารตัน" = นับเป็นน้ำมันงานตัด แล้วหารด้วยตันที่ตัดในวันนั้น'
    >
      <div className="space-y-4">
        {!purposes.managed && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ตอนนี้ใช้รายการมาตรฐานอยู่ ถ้าต้องการเพิ่มงานเอง ให้รัน SQL ขั้นที่ 30c (step30-fuel-all.sql) ใน Supabase ก่อน
          </p>
        )}
        {editable && (
          <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="new-purpose" className="sr-only">
              ชื่องานใหม่
            </label>
            <input
              id="new-purpose"
              value={name}
              maxLength={40}
              placeholder="ชื่องานใหม่ เช่น ปั้นคันดิน"
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
            <label className="flex shrink-0 items-center gap-1.5 text-sm text-slate-700">
              <input type="checkbox" checked={forCut} onChange={(e) => setForCut(e.target.checked)} className="size-4 accent-emerald-700" />
              หารตัน
            </label>
            <Button type="submit" pending={pending} disabled={!name.trim()} className="shrink-0">
              <Plus className="size-4" aria-hidden /> เพิ่มงาน
            </Button>
          </form>
        )}
        <FormError message={error} />
        {notice && (
          <p role="status" className="text-sm text-emerald-700">
            {notice}
          </p>
        )}
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {purposes.all.map((p) => (
            <li key={p.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className={`rounded-full px-2.5 py-0.5 text-sm ${p.tone} ${p.active ? "" : "line-through opacity-50"}`}>{p.label}</span>
              {p.label !== p.key && <span className="text-xs text-slate-400">({p.key})</span>}
              <span className="flex-1" />
              <label className="flex items-center gap-1.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={p.forCut}
                  disabled={!editable || pending}
                  onChange={(e) => run(() => updateFuelPurpose(p.key, { for_cut: e.target.checked }), e.target.checked ? `"${p.label}" นับหารตันแล้ว` : `"${p.label}" ไม่นับหารตันแล้ว`)}
                  className="size-4 accent-emerald-700"
                />
                หารตัน
              </label>
              {editable && (
                <>
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={pending}
                    onClick={() => run(() => updateFuelPurpose(p.key, { active: !p.active }), p.active ? `ซ่อน "${p.label}" แล้ว` : `แสดง "${p.label}" แล้ว`)}
                    aria-label={p.active ? `ซ่อน ${p.label}` : `แสดง ${p.label}`}
                    title={p.active ? "ซ่อน" : "แสดง"}
                  >
                    {p.active ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                  </button>
                  <button
                    type="button"
                    className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm(`ลบงาน "${p.label}" ออกจากรายการ? (รายการน้ำมันเก่ายังเก็บชื่องานนี้ไว้)`))
                        run(() => deleteFuelPurpose(p.key), `ลบ "${p.label}" แล้ว`);
                    }}
                    aria-label={`ลบ ${p.label}`}
                    title="ลบ"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
