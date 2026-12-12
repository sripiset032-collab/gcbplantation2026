"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Fuel, Trash2 } from "lucide-react";
import { deleteFuelDraw, saveFuelDraw } from "@/app/(app)/fuel/draw-actions";
import { Modal } from "@/components/ui/modal";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { defaultPurpose, purposeInfo, VEHICLE_ICON } from "@/lib/fuel";
import type { DrawOptions } from "@/lib/fuel-draws";

const n0 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
const n2 = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dShort = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });

/** Step 30b: ปุ่ม "เบิกน้ำมันจากแกลลอน" + รายการเบิกล่าสุด */
export function FuelDrawPanel({ options, userId, canManage, initialOpen = false }: { options: DrawOptions; userId: string; canManage: boolean; initialOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (initialOpen) setOpen(true);
  }, [initialOpen]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const blank = () => ({
    date: options.today,
    plantId: options.plants[0]?.id ?? "",
    subPlotId: "",
    machine: "",
    purpose: "",
    liters: "",
    note: "",
  });
  const [v, setV] = useState(blank);

  const stock = options.stock[v.plantId];
  const liters = Number(v.liters.replace(/,/g, "")) || 0;
  const mType = options.machines.find((m) => m.name === v.machine)?.type;
  const purpose = v.purpose || (mType ? (defaultPurpose(mType) ?? "") : "");
  const plots = options.subPlots.filter((s) => s.plantId === v.plantId);

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!v.machine) return setError("กรุณาเลือกรถ/เครื่องจักร");
    if (!purpose) return setError("กรุณาเลือกว่าใช้ทำอะไร");
    if (!(liters > 0)) return setError("กรุณากรอกจำนวนลิตร");
    start(async () => {
      const r = await saveFuelDraw({ ...v, purpose, liters, subPlotId: v.subPlotId || null });
      if (!r.ok) return setError(r.error);
      setOpen(false);
      router.refresh();
    });
  }

  function remove(id: string) {
    if (!window.confirm("ลบรายการเบิกน้ำมันนี้ใช่หรือไม่?")) return;
    start(async () => {
      const r = await deleteFuelDraw(id);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  if (options.plants.length === 0) return null;

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="w-full sm:w-auto"
        onClick={() => {
          setV(blank());
          setError(null);
          setOpen(true);
        }}
      >
        <Fuel className="size-4" aria-hidden /> เบิกน้ำมันจากแกลลอน
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="เบิกน้ำมันจากแกลลอนไปเติมรถ" description="ต้นทุนคิดจากราคาเฉลี่ยของน้ำมันในแกลลอน แล้วไปนับเป็นน้ำมันของรถคันนั้น" size="lg">
        {!options.ready ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ต้องรัน SQL ขั้นที่ 30b (step30-fuel-all.sql) ใน Supabase ก่อน จึงจะบันทึกการเบิกได้
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              🛢️ คงเหลือในแกลลอน:{" "}
              <strong>{stock ? `${n0.format(Math.max(0, stock.liters))} ลิตร` : "0 ลิตร"}</strong>
              {stock?.avgPrice ? ` · เฉลี่ย ${n2.format(stock.avgPrice)} บาท/ลิตร` : ""}
              {liters > 0 && stock?.avgPrice ? (
                <span className="block">
                  เบิก {n2.format(liters)} ลิตร ≈ <strong>{n2.format(liters * stock.avgPrice)} บาท</strong>
                </span>
              ) : null}
              {stock && liters > stock.liters + 0.5 && <span className="block text-rose-700">เบิกมากกว่าที่เหลือในแกลลอน · ตรวจว่าบันทึกการซื้อเข้าแกลลอนครบหรือยัง</span>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="วันที่เบิก" htmlFor="draw-date" required>
                <input id="draw-date" type="date" value={v.date} max={options.today} onChange={(e) => setV({ ...v, date: e.target.value })} className={inputClass} />
              </Field>
              {options.plants.length > 1 && (
                <Field label="Plant (แกลลอนของที่ไหน)" htmlFor="draw-plant" required>
                  <select id="draw-plant" value={v.plantId} onChange={(e) => setV({ ...v, plantId: e.target.value, subPlotId: "" })} className={inputClass}>
                    {options.plants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="เติมให้รถ/เครื่องจักร" htmlFor="draw-machine" required>
                <select id="draw-machine" value={v.machine} onChange={(e) => setV({ ...v, machine: e.target.value, purpose: "" })} className={inputClass}>
                  <option value="">เลือก…</option>
                  {options.machines.map((m) => (
                    <option key={m.name} value={m.name}>
                      {VEHICLE_ICON[m.type]} {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="จำนวนลิตร" htmlFor="draw-liters" required>
                <input
                  id="draw-liters"
                  inputMode="decimal"
                  value={v.liters}
                  onChange={(e) => setV({ ...v, liters: e.target.value })}
                  className={`${inputClass} text-right tabular-nums`}
                  placeholder="เช่น 20"
                />
              </Field>
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-700">
                ใช้ทำอะไร<span className="ml-0.5 text-rose-600">*</span>
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="ใช้ทำอะไร">
                {options.purposes.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={purpose === p.key}
                    onClick={() => setV({ ...v, purpose: p.key })}
                    className={`rounded-full px-2.5 py-1 text-xs ring-1 ring-inset ${purpose === p.key ? "bg-sky-700 text-white ring-sky-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="แปลง (ไม่บังคับ)" htmlFor="draw-plot">
                <select id="draw-plot" value={v.subPlotId} onChange={(e) => setV({ ...v, subPlotId: e.target.value })} className={inputClass}>
                  <option value="">ไม่ระบุแปลง</option>
                  {plots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="หมายเหตุ (ไม่บังคับ)" htmlFor="draw-note">
                <input id="draw-note" value={v.note} maxLength={200} onChange={(e) => setV({ ...v, note: e.target.value })} className={inputClass} />
              </Field>
            </div>

            <FormError message={error} />
            <FormActions>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                ยกเลิก
              </Button>
              <Button type="submit" pending={pending}>
                บันทึกการเบิก
              </Button>
            </FormActions>
          </form>
        )}

        {options.ready && options.recent.length > 0 && (
          <div className="mt-6 space-y-2">
            <p className="text-sm font-semibold text-slate-700">เบิกล่าสุด</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {options.recent.map((d) => (
                <li key={d.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="w-14 shrink-0 text-slate-500">{dShort.format(new Date(`${d.date}T00:00:00Z`))}</span>
                  <span className="min-w-0 flex-1">
                    {d.machine} · {n2.format(d.liters)} ล. · ฿{n0.format(d.baht)}
                    <span className="block text-xs text-slate-500">
                      {d.purpose ? purposeInfo(d.purpose, options.purposes).label : "ไม่ระบุ"}
                      {d.plotName ? ` · ${d.plotName}` : ""}
                      {d.note ? ` · ${d.note}` : ""}
                    </span>
                  </span>
                  {(canManage || d.createdBy === userId) && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => remove(d.id)}
                      className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`ลบการเบิก ${d.machine} ${d.date}`}
                      title="ลบ"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
}
