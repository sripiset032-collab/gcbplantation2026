"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveSubPlot, type SubPlotInput } from "@/app/(app)/plants/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { RaiInput } from "@/components/ui/rai-input";

const CROP_SUGGESTIONS = ["หญ้าเนเปียร์ปากช่อง 1", "หญ้าเนเปียร์สุวรรณภูมิ", "หญ้าเนเปียร์", "ข้าวฟ่างยักษ์", "ซูเปอร์ข้าวฟ่าง"];

type FormValues = Omit<SubPlotInput, "area_rai" | "budget" | "target_tons" | "target_revenue" | "planting_date" | "planted_rai"> & {
  area_rai: string;
  planted_rai: string;
  budget: string;
  target_tons: string;
  target_revenue: string;
  planting_date: string;
};

const toForm = (v: SubPlotInput): FormValues => ({
  ...v,
  area_rai: String(v.area_rai),
  planted_rai: v.planted_rai === null || v.planted_rai === undefined ? "" : String(v.planted_rai),
  budget: String(v.budget),
  target_tons: String(v.target_tons),
  target_revenue: String(v.target_revenue),
  planting_date: v.planting_date?.slice(0, 10) ?? "",
});

export function SubPlotForm({
  plants,
  initial,
  onDone,
  onCancel,
}: {
  plants: { id: string; name: string }[];
  initial: SubPlotInput;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<FormValues>(toForm(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set =
    (key: keyof FormValues) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const num = (s: string) => (s.trim() === "" ? 0 : Number(s));
    startTransition(async () => {
      const { planted_rai: plantedText, ...rest } = values;
      const result = await saveSubPlot({
        ...rest,
        area_rai: num(values.area_rai),
        budget: num(values.budget),
        target_tons: num(values.target_tons),
        target_revenue: num(values.target_revenue),
        planting_date: values.planting_date || null,
        ...(initial.planted_rai !== undefined ? { planted_rai: plantedText.trim() === "" ? null : Number(plantedText) } : {}),
      });
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plant" htmlFor="sp-plant" required>
          <select id="sp-plant" required value={values.plant_id} onChange={set("plant_id")} className={inputClass}>
            <option value="" disabled>
              เลือก Plant
            </option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ชื่อแปลงย่อย" htmlFor="sp-name" required>
          <input id="sp-name" required value={values.name} onChange={set("name")} className={inputClass} placeholder="เช่น แปลง A1" />
        </Field>
        <Field label="ชนิดพืช" htmlFor="sp-crop">
          <input id="sp-crop" list="crop-suggestions" value={values.crop_type} onChange={set("crop_type")} className={inputClass} />
          <datalist id="crop-suggestions">
            {CROP_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="พื้นที่ (ไร่-งาน-ตร.วา)" htmlFor="sp-area">
          <RaiInput id="sp-area" label="พื้นที่" value={values.area_rai} onChange={(v) => setValues((x) => ({ ...x, area_rai: v }))} />
        </Field>
        {initial.planted_rai !== undefined && (
          <Field label="ปลูกจริง (ไร่-งาน-ตร.วา)" htmlFor="sp-planted" hint="ว่าง = ปลูกเต็มพื้นที่ · ใช้เป็นเป้าการตัดให้ครบรอบ">
            <RaiInput id="sp-planted" label="ปลูกจริง" placeholder="เต็ม" value={values.planted_rai} onChange={(v) => setValues((x) => ({ ...x, planted_rai: v }))} />
          </Field>
        )}
        <Field label="งบประมาณ (บาท)" htmlFor="sp-budget">
          <input id="sp-budget" type="number" inputMode="decimal" min={0} step="0.01" value={values.budget} onChange={set("budget")} className={inputClass} />
        </Field>
        <Field label="เป้าหมายผลผลิต (ตัน)" htmlFor="sp-tons">
          <input id="sp-tons" type="number" inputMode="decimal" min={0} step="0.001" value={values.target_tons} onChange={set("target_tons")} className={inputClass} />
        </Field>
        <Field label="เป้าหมายรายได้ (บาท)" htmlFor="sp-revenue">
          <input id="sp-revenue" type="number" inputMode="decimal" min={0} step="0.01" value={values.target_revenue} onChange={set("target_revenue")} className={inputClass} />
        </Field>
        <Field label="วันที่ปลูก" htmlFor="sp-planting">
          <input id="sp-planting" type="date" value={values.planting_date} onChange={set("planting_date")} className={inputClass} />
        </Field>
      </div>
      <Field label="หมายเหตุ (เช่น เลขโฉนด หรือสถานะการเก็บเกี่ยว)" htmlFor="sp-note">
        <textarea id="sp-note" rows={2} value={values.harvest_status_note} onChange={set("harvest_status_note")} className={inputClass} />
      </Field>
      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending}>
          บันทึก
        </Button>
      </FormActions>
    </form>
  );
}
