"use client";

import { useState, useTransition, type FormEvent } from "react";
import { savePlant, type PlantInput } from "@/app/(app)/plants/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";

export function PlantForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: PlantInput;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<PlantInput>(
    initial ?? { code: "", name: "", location: "", manager_name: "", dn_label: "", source: "", grass_cost_per_ton: "", grass_cost_scg_per_ton: "" },
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (key: keyof PlantInput) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await savePlant(values);
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="รหัส Plant" htmlFor="plant-code" required hint="เช่น P1, P2">
          <input id="plant-code" required maxLength={20} value={values.code} onChange={set("code")} className={inputClass} />
        </Field>
        <Field label="ชื่อ Plant" htmlFor="plant-name" required className="sm:col-span-2" hint="เช่น Plant 1: สระบุรี">
          <input id="plant-name" required value={values.name} onChange={set("name")} className={inputClass} />
        </Field>
      </div>
      <Field label="ที่ตั้ง" htmlFor="plant-location">
        <input id="plant-location" value={values.location} onChange={set("location")} className={inputClass} placeholder="อำเภอ / จังหวัด" />
      </Field>
      <Field label="ผู้จัดการ Plant" htmlFor="plant-manager">
        <input id="plant-manager" value={values.manager_name} onChange={set("manager_name")} className={inputClass} />
      </Field>
      <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">แสดงในใบส่งของ (ลูกค้าเห็น)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ชื่อ Plant ในใบส่งของ" htmlFor="plant-dn-label" hint="เช่น Plant 1 (ว่างไว้ = ใช้ชื่อ Plant)">
            <input id="plant-dn-label" value={values.dn_label} onChange={set("dn_label")} className={inputClass} placeholder="Plant 1" />
          </Field>
          <Field label="Source (แหล่งที่มา)" htmlFor="plant-source" hint="เช่น ห้วยแร่, สร่างโศก">
            <input id="plant-source" value={values.source} onChange={set("source")} className={inputClass} placeholder="ห้วยแร่" />
          </Field>
        </div>
      </fieldset>
      <fieldset className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">ต้นทุนภายใน (ลูกค้าไม่เห็น)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="ค่าหญ้า (บาท/ตัน)"
            htmlFor="plant-grass-cost"
            hint="ทุกการขายจาก Plant นี้ ระบบจะลงค่าใช้จ่ายหมวด &quot;ค่าหญ้า&quot; = ตัน × อัตรานี้ ให้อัตโนมัติ (0 = ไม่ลง) · ถ้ามีช่อง SCG ด้านขวา อัตรานี้คือกรณีตัดโดยกลุ่มวิสาหกิจ"
          >
            <input
              id="plant-grass-cost"
              inputMode="decimal"
              value={values.grass_cost_per_ton}
              onChange={set("grass_cost_per_ton")}
              className={inputClass}
              placeholder="เช่น 230"
            />
          </Field>
          {values.grass_cost_scg_per_ton !== null && (
            <Field
              label="ค่าหญ้า กรณีตัดโดย SCG (บาท/ตัน)"
              htmlFor="plant-grass-cost-scg"
              hint="ใส่ตัวเลขแล้ว หน้าขายจะให้เลือกผู้ตัด: กลุ่มวิสาหกิจ หรือ SCG (ว่างไว้ = ไม่มีทางเลือก)"
            >
              <input
                id="plant-grass-cost-scg"
                inputMode="decimal"
                value={values.grass_cost_scg_per_ton}
                onChange={set("grass_cost_scg_per_ton")}
                className={inputClass}
                placeholder="เช่น 200"
              />
            </Field>
          )}
        </div>
      </fieldset>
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
