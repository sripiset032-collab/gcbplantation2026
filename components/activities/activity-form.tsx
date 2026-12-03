"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Camera, LoaderCircle, Trash2 } from "lucide-react";
import { saveActivity, type ActivityInput } from "@/app/(app)/activities/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { ACTIVITY_STATUSES, STAGES } from "@/lib/constants";
import { compressImage, formatFileSize } from "@/lib/image-compression";
import { uploadEvidence } from "@/lib/storage";
import type { FormOptions } from "@/lib/activities";

function suggestStatus(v: ActivityInput): string {
  if (v.actual_percent >= 100) return "เสร็จสิ้น";
  if (v.actual_percent < v.plan_percent) return "ล่าช้า";
  if (v.plan_date && v.actual_date && v.actual_date > v.plan_date) return "ล่าช้า";
  return "กำลังดำเนินการ";
}

const clampPercent = (s: string) => {
  const x = Number(s);
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(100, x));
};

export function ActivityForm({
  initial,
  options,
  onDone,
  onCancel,
}: {
  initial: ActivityInput;
  options: FormOptions;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ActivityInput>(initial);
  const [statusTouched, setStatusTouched] = useState(Boolean(initial.id));
  const [photo, setPhoto] = useState<{ file: File; preview: string; originalSize: number } | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");

  const subPlots = useMemo(
    () => options.subPlots.filter((s) => s.plantId === values.plant_id),
    [options.subPlots, values.plant_id],
  );

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function update(patch: Partial<ActivityInput>) {
    setValues((prev) => {
      const next = { ...prev, ...patch };
      if (!statusTouched) next.status = suggestStatus(next);
      return next;
    });
  }

  async function onPhotoSelected(file: File | undefined) {
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const compressed = await compressImage(file);
      setPhoto({ file: compressed, preview: URL.createObjectURL(compressed), originalSize: file.size });
    } finally {
      setCompressing(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      let photoUrl = values.photo_url;
      if (photo) {
        setPhase("uploading");
        try {
          photoUrl = await uploadEvidence(photo.file, "activities");
        } catch (err) {
          setPhase("idle");
          setError(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
          return;
        }
      }
      setPhase("saving");
      const result = await saveActivity({ ...values, photo_url: photoUrl });
      setPhase("idle");
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  const shownPhoto = photo?.preview ?? values.photo_url;

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plant" htmlFor="act-plant" required>
          <select
            id="act-plant"
            required
            value={values.plant_id}
            onChange={(e) => update({ plant_id: e.target.value, sub_plot_id: "" })}
            className={inputClass}
          >
            <option value="" disabled>
              เลือก Plant
            </option>
            {options.plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="แปลงย่อย" htmlFor="act-subplot" required>
          <select
            id="act-subplot"
            required
            value={values.sub_plot_id}
            onChange={(e) => update({ sub_plot_id: e.target.value })}
            className={inputClass}
            disabled={!values.plant_id}
          >
            <option value="" disabled>
              {subPlots.length ? "เลือกแปลงย่อย" : "Plant นี้ยังไม่มีแปลงย่อย"}
            </option>
            {subPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ขั้นตอน" htmlFor="act-stage" required>
          <select
            id="act-stage"
            value={values.stage_index}
            onChange={(e) => update({ stage_index: Number(e.target.value) })}
            className={inputClass}
          >
            {STAGES.map((name, i) => (
              <option key={name} value={i}>
                {i + 1}. {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ชื่อกิจกรรม" htmlFor="act-task" required>
          <input
            id="act-task"
            required
            value={values.task_name}
            onChange={(e) => update({ task_name: e.target.value })}
            className={inputClass}
            placeholder="เช่น ไถดะ, ใส่ปุ๋ยรอบ 1"
          />
        </Field>
        <Field label="วันที่ตามแผน" htmlFor="act-plan-date">
          <input
            id="act-plan-date"
            type="date"
            value={values.plan_date ?? ""}
            onChange={(e) => update({ plan_date: e.target.value || null })}
            className={inputClass}
          />
        </Field>
        <Field label="วันที่ทำจริง" htmlFor="act-actual-date">
          <input
            id="act-actual-date"
            type="date"
            value={values.actual_date ?? ""}
            onChange={(e) => update({ actual_date: e.target.value || null })}
            className={inputClass}
          />
        </Field>
        <Field label="ความคืบหน้าตามแผน (%)" htmlFor="act-plan-pct" hint="สัดส่วนของขั้นตอนนี้ที่ควรเสร็จ">
          <input
            id="act-plan-pct"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="1"
            value={values.plan_percent}
            onChange={(e) => update({ plan_percent: clampPercent(e.target.value) })}
            className={inputClass}
          />
        </Field>
        <Field label="ความคืบหน้าจริง (%)" htmlFor="act-actual-pct" hint="สัดส่วนของขั้นตอนนี้ที่ทำเสร็จจริง">
          <input
            id="act-actual-pct"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="1"
            value={values.actual_percent}
            onChange={(e) => update({ actual_percent: clampPercent(e.target.value) })}
            className={inputClass}
          />
        </Field>
        <Field label="สถานะ" htmlFor="act-status" required className="sm:col-span-2" hint={statusTouched ? undefined : "ระบบเลือกให้อัตโนมัติจาก % และวันที่ เปลี่ยนเองได้"}>
          <select
            id="act-status"
            value={values.status}
            onChange={(e) => {
              setStatusTouched(true);
              setValues((v) => ({ ...v, status: e.target.value }));
            }}
            className={inputClass}
          >
            {ACTIVITY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">รูปถ่ายหน้างาน</p>
        {shownPhoto ? (
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shownPhoto} alt="ตัวอย่างรูปหน้างาน" className="size-24 rounded-lg border border-slate-200 object-cover" />
            <div className="space-y-2 text-xs text-slate-500">
              {photo && (
                <p>
                  ลดขนาดจาก {formatFileSize(photo.originalSize)} เหลือ {formatFileSize(photo.file.size)}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <Camera className="size-4" aria-hidden /> เปลี่ยนรูป
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onPhotoSelected(e.target.files?.[0])} />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPhoto(null);
                    setValues((v) => ({ ...v, photo_url: null }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="size-4" aria-hidden /> เอารูปออก
                </button>
              </div>
            </div>
          </div>
        ) : (
          <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600 hover:border-emerald-400 hover:bg-emerald-50/40">
            {compressing ? (
              <LoaderCircle className="size-6 animate-spin text-emerald-700" aria-hidden />
            ) : (
              <Camera className="size-6 text-emerald-700" aria-hidden />
            )}
            <span className="font-medium">{compressing ? "กำลังย่อขนาดรูป…" : "ถ่ายรูปหรือเลือกรูป"}</span>
            <span className="text-xs text-slate-400">ระบบย่อขนาดอัตโนมัติก่อนอัปโหลด เหมาะกับเน็ตมือถือ</span>
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onPhotoSelected(e.target.files?.[0])} />
          </label>
        )}
      </div>

      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending} disabled={compressing}>
          {phase === "uploading" ? "กำลังอัปโหลดรูป…" : phase === "saving" ? "กำลังบันทึก…" : "บันทึกกิจกรรม"}
        </Button>
      </FormActions>
    </form>
  );
}
