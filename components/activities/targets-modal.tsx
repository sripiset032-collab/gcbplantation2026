"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { saveOperationTargets, type TargetsInput } from "@/app/(app)/activities/actions";
import type { OperationTargets, PlantGroup } from "@/lib/activities";

/**
 * Step 29b: ผู้บริหารตั้งเป้าหมาย/เกณฑ์ต่อ Plant — ทุกค่าเว้นว่างได้ (ว่าง = ไม่เตือน / แสดง N/A)
 * ใช้กับ: Yield เป้าหมาย, รอบให้น้ำถัดไป, ปริมาณน้ำมาตรฐาน, ต้นทุนต่อไร่/ต่อตัน (แจ้งเตือน)
 */
const FIELDS: { key: keyof Omit<TargetsInput, "plant_id">; label: string; unit: string; hint?: string; step?: string }[] = [
  { key: "target_yield_ton_rai", label: "Yield เป้าหมายต่อรอบตัด", unit: "ตัน/ไร่", step: "0.01" },
  { key: "cuts_per_year", label: "จำนวนรอบตัดต่อปี (เป้า)", unit: "รอบ/ปี", step: "0.1" },
  { key: "irrigation_every_days", label: "ให้น้ำทุก ๆ", unit: "วัน", hint: "ใช้คำนวณ “รอบให้น้ำถัดไป” และแจ้งเตือนเมื่อเลยกำหนด", step: "1" },
  { key: "water_m3_per_rai", label: "ปริมาณน้ำมาตรฐาน", unit: "ลบ.ม./ไร่", step: "0.1" },
  { key: "water_tolerance_pct", label: "ยอมให้ต่างจากมาตรฐานได้", unit: "%", hint: "เช่น 20 = เตือนเมื่อใช้น้ำมากหรือน้อยกว่ามาตรฐานเกิน 20%", step: "1" },
  { key: "target_cost_per_rai", label: "ต้นทุนเป้าหมายต่อไร่", unit: "บาท/ไร่", step: "0.01" },
  { key: "target_cost_per_ton", label: "ต้นทุนเป้าหมายต่อตัน", unit: "บาท/ตัน", step: "0.01" },
];

const COL: Record<(typeof FIELDS)[number]["key"], keyof OperationTargets> = {
  target_yield_ton_rai: "targetYieldTonRai",
  cuts_per_year: "cutsPerYear",
  irrigation_every_days: "irrigationEveryDays",
  water_m3_per_rai: "waterM3PerRai",
  water_tolerance_pct: "waterTolerancePct",
  target_cost_per_rai: "targetCostPerRai",
  target_cost_per_ton: "targetCostPerTon",
};

export function TargetsModal({ open, onClose, plants, targets }: { open: boolean; onClose: () => void; plants: PlantGroup[]; targets: OperationTargets[] }) {
  const router = useRouter();
  const [plantId, setPlantId] = useState(plants[0]?.id ?? "");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const t = targets.find((x) => x.plantId === plantId);
    const next: Record<string, string> = {};
    for (const f of FIELDS) {
      const v = t?.[COL[f.key]];
      next[f.key] = typeof v === "number" ? String(v) : "";
    }
    setVals(next);
    setError(null);
  }, [open, plantId, targets]);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const input = { plant_id: plantId } as TargetsInput;
    for (const f of FIELDS) {
      const raw = (vals[f.key] ?? "").trim();
      input[f.key] = raw === "" ? null : Number(raw);
    }
    start(async () => {
      const res = await saveOperationTargets(input);
      if (!res.ok) return setError(res.error ?? "บันทึกไม่สำเร็จ");
      router.refresh();
      onClose();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="ตั้งเป้าหมายและเกณฑ์แจ้งเตือน" description="ตั้งแยกต่อ Plant · เว้นว่างได้ (ว่าง = ไม่ใช้เกณฑ์นั้น)">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Plant" htmlFor="tg-plant">
          <select id="tg-plant" className={inputClass} value={plantId} onChange={(e) => setPlantId(e.target.value)}>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <Field key={f.key} label={`${f.label} (${f.unit})`} htmlFor={`tg-${f.key}`} hint={f.hint}>
              <input
                id={`tg-${f.key}`}
                type="number"
                inputMode="decimal"
                min="0"
                step={f.step}
                className={inputClass}
                value={vals[f.key] ?? ""}
                onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))}
                placeholder="ไม่ตั้ง"
              />
            </Field>
          ))}
        </div>
        <FormError message={error} />
        <FormActions>
          <Button type="button" variant="secondary" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button type="submit" pending={pending} disabled={!plantId}>
            บันทึกเป้าหมาย
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
}
