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
    initial ?? { code: "", name: "", location: "", manager_name: "" },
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
