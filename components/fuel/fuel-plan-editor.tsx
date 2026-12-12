"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Target } from "lucide-react";
import { saveFuelPlans } from "@/app/(app)/fuel/actions";
import { Modal } from "@/components/ui/modal";
import { Button, FormActions, FormError, inputClass } from "@/components/ui/form";
import { purposeInfo, VEHICLE_ICON, type FuelPurpose, type VehicleType } from "@/lib/fuel";
import { DEFAULT_PLAN_KEYS, type FuelPlan } from "@/lib/fuel-report";

const parse = (s: string): number | null => {
  const t = s.replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

export function FuelPlanEditor({ plans, ready, extraKeys, purposes }: { plans: FuelPlan[]; ready: boolean; extraKeys: [string, string][]; purposes: FuelPurpose[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const keys: [string, string][] = [];
  for (const k of [...DEFAULT_PLAN_KEYS, ...extraKeys, ...plans.map((p) => [p.vehicleType, p.purpose] as [string, string])])
    if (!keys.some(([a, b]) => a === k[0] && b === k[1])) keys.push(k);
  const id = (k: [string, string]) => `${k[0]}|${k[1]}`;
  const initial = () =>
    Object.fromEntries(
      keys.map((k) => {
        const p = plans.find((x) => x.vehicleType === k[0] && x.purpose === k[1]);
        return [id(k), { baht: p?.bahtPerTon != null ? String(p.bahtPerTon) : "", liters: p?.litersPerTon != null ? String(p.litersPerTon) : "" }];
      }),
    );
  const [values, setValues] = useState<Record<string, { baht: string; liters: string }>>(initial);

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const rows = keys.map((k) => ({
      vehicleType: k[0],
      purpose: k[1],
      bahtPerTon: parse(values[id(k)]?.baht ?? ""),
      litersPerTon: parse(values[id(k)]?.liters ?? ""),
    }));
    if (rows.some((r) => Number.isNaN(r.bahtPerTon) || Number.isNaN(r.litersPerTon))) return setError("กรุณากรอกตัวเลขให้ถูกต้อง");
    start(async () => {
      const r = await saveFuelPlans(rows);
      if (!r.ok) return setError(r.error);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="py-1.5"
        onClick={() => {
          setValues(initial());
          setError(null);
          setOpen(true);
        }}
      >
        <Target className="size-4" aria-hidden /> ตั้งแผนน้ำมัน/ตัน
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="แผนน้ำมันต่อตันที่ตัด" description="ใส่เป็นบาทต่อตัน และ/หรือ ลิตรต่อตัน · เว้นว่าง = ไม่มีแผน" size="lg">
        {!ready ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ต้องรัน SQL ขั้นที่ 30 (step30-fuel-all.sql) ใน Supabase ก่อน จึงจะบันทึกแผนได้
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <div className="grid grid-cols-[1fr_7rem_7rem] gap-2 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
                <span>ประเภทรถ · งาน</span>
                <span className="text-right">บาท/ตัน</span>
                <span className="text-right">ลิตร/ตัน</span>
              </div>
              {keys.map((k) => {
                const v = values[id(k)] ?? { baht: "", liters: "" };
                const label = `${k[0]} · ${purposeInfo(k[1], purposes).label}`;
                return (
                  <div key={id(k)} className="grid grid-cols-[1fr_7rem_7rem] items-center gap-2 border-t border-slate-100 px-3 py-2">
                    <span className="text-sm text-slate-800">
                      {VEHICLE_ICON[k[0] as VehicleType] ?? "⚙️"} {label}
                    </span>
                    <input
                      aria-label={`แผนบาทต่อตัน ${label}`}
                      inputMode="decimal"
                      value={v.baht}
                      onChange={(e) => setValues((s) => ({ ...s, [id(k)]: { ...v, baht: e.target.value } }))}
                      className={`${inputClass} py-1.5 text-right tabular-nums`}
                      placeholder="–"
                    />
                    <input
                      aria-label={`แผนลิตรต่อตัน ${label}`}
                      inputMode="decimal"
                      value={v.liters}
                      onChange={(e) => setValues((s) => ({ ...s, [id(k)]: { ...v, liters: e.target.value } }))}
                      className={`${inputClass} py-1.5 text-right tabular-nums`}
                      placeholder="–"
                    />
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-500">แผนรวมงานตัด = ผลรวมของทุกแถวที่ใส่แผนไว้ ใช้เทียบในสรุปรายเดือนและ YTD</p>
            <FormError message={error} />
            <FormActions>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                ยกเลิก
              </Button>
              <Button type="submit" pending={pending}>
                บันทึกแผน
              </Button>
            </FormActions>
          </form>
        )}
      </Modal>
    </>
  );
}
