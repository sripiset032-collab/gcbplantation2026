"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Eye, EyeOff, Pencil, Plus, Tractor, Trash2, X } from "lucide-react";
import {
  addFuelMachine,
  deleteFuelMachine,
  renameFuelMachine,
  setFuelMachineActive,
  setFuelMachineCutter,
  setFuelMachineType,
} from "@/app/(app)/settings/fuel-machine-actions";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, FormError, inputClass } from "@/components/ui/form";
import type { ActionResult } from "@/lib/errors";
import { VEHICLE_ICON, VEHICLE_TYPES, type FuelMachine } from "@/lib/fuel";

const iconBtn =
  "grid size-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-emerald-700";

export function FuelMachineManager({
  machines,
  managed,
  canEdit,
}: {
  machines: FuelMachine[];
  managed: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [toDelete, setToDelete] = useState<FuelMachine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editable = canEdit && managed;

  function run(action: () => Promise<ActionResult>, done?: string, after?: () => void) {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await action();
      if (!r.ok) return setError(r.error);
      after?.();
      if (done) setNotice(done);
      router.refresh();
    });
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    run(() => addFuelMachine(name), `เพิ่ม "${name}" แล้ว`, () => setNewName(""));
  }

  function saveRename(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { id, name } = editing;
    run(() => renameFuelMachine(id, name), "เปลี่ยนชื่อแล้ว (รายการค่าน้ำมันเก่ายังแสดงชื่อเดิม)", () => setEditing(null));
  }

  return (
    <Card title="เครื่องจักรที่เติมน้ำมัน" description="รายชื่อที่ให้แบ่งยอดเงิน เมื่อบันทึกค่าใช้จ่ายหมวดค่าน้ำมัน · เลือกประเภทรถเพื่อใช้แยกในหน้าน้ำมัน ÷ ตัน · กดรูปรถแทรกเตอร์เพื่อเลือกว่าเครื่องไหนคือรถตัด (ใช้คิดค่าตัด บาท/ตัน)">
      <div className="space-y-4">
        {!managed && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ตอนนี้ใช้รายชื่อมาตรฐาน 4 เครื่องอยู่ ถ้าต้องการเพิ่มหรือแก้ชื่อ ให้รัน SQL ขั้นที่ 19 (step19-fuel-details.sql) ใน Supabase ก่อน
          </p>
        )}

        {editable && (
          <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="new-machine" className="sr-only">
              ชื่อเครื่องจักรใหม่
            </label>
            <input
              id="new-machine"
              value={newName}
              maxLength={60}
              placeholder="ชื่อเครื่องจักรใหม่ เช่น รถไถเล็ก"
              onChange={(e) => setNewName(e.target.value)}
              className={inputClass}
            />
            <Button type="submit" pending={pending} disabled={!newName.trim()} className="shrink-0">
              <Plus className="size-4" aria-hidden /> เพิ่มเครื่องจักร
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
          {machines.map((m) => (
            <li key={m.id ?? m.name} className="flex flex-wrap items-center gap-2 px-3 py-2">
              {editing?.id === m.id && m.id ? (
                <form onSubmit={saveRename} className="flex min-w-0 flex-1 items-center gap-1">
                  <label htmlFor={`rename-m-${m.id}`} className="sr-only">
                    ชื่อเครื่องจักร
                  </label>
                  <input
                    id={`rename-m-${m.id}`}
                    autoFocus
                    value={editing.name}
                    maxLength={60}
                    onChange={(e) => setEditing({ id: m.id!, name: e.target.value })}
                    className={inputClass}
                  />
                  <button type="submit" className={iconBtn} disabled={pending || !editing.name.trim()} aria-label="บันทึกชื่อ">
                    <Check className="size-4" aria-hidden />
                  </button>
                  <button type="button" className={iconBtn} onClick={() => setEditing(null)} aria-label="ยกเลิก">
                    <X className="size-4" aria-hidden />
                  </button>
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className={m.active ? "truncate font-medium text-slate-900" : "truncate font-medium text-slate-400 line-through"}>
                      {m.name}
                    </p>
                    {!m.active && <p className="text-xs text-slate-500">ซ่อนอยู่ (ไม่แสดงในฟอร์ม)</p>}
                    {m.isCutter && <p className="text-xs text-amber-700">นับเป็นรถตัด · ใช้คิดค่าตัด บาท/ตัน</p>}
                  </div>
                  {editable && m.id ? (
                    <select
                      aria-label={`ประเภทรถของ ${m.name}`}
                      value={m.vehicleType}
                      disabled={pending}
                      onChange={(e) => run(() => setFuelMachineType(m.id!, e.target.value), `ตั้ง "${m.name}" เป็น${e.target.value}แล้ว`)}
                      className={`${inputClass} w-auto shrink-0 py-1.5 text-sm ${m.vehicleTypeSet ? "" : "border-dashed text-slate-500"}`}
                      title={m.vehicleTypeSet ? "ประเภทรถ" : "ระบบเดาจากชื่อ · เลือกเพื่อยืนยัน"}
                    >
                      {VEHICLE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {VEHICLE_ICON[t]} {t}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="shrink-0 text-xs text-slate-500">
                      {VEHICLE_ICON[m.vehicleType]} {m.vehicleType}
                    </span>
                  )}
                  {editable && m.id && (
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={pending}
                        onClick={() => setEditing({ id: m.id!, name: m.name })}
                        aria-label={`แก้ชื่อ ${m.name}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} ${m.isCutter ? "text-amber-700" : ""}`}
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => setFuelMachineCutter(m.id!, !m.isCutter),
                            m.isCutter ? `"${m.name}" ไม่นับเป็นรถตัดแล้ว` : `"${m.name}" นับเป็นรถตัดแล้ว`,
                          )
                        }
                        aria-pressed={m.isCutter}
                        aria-label={m.isCutter ? `เลิกนับ ${m.name} เป็นรถตัด` : `นับ ${m.name} เป็นรถตัด`}
                        title={m.isCutter ? "เลิกนับเป็นรถตัด" : "นับเป็นรถตัด (ใช้คิดค่าตัด บาท/ตัน)"}
                      >
                        <Tractor className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={pending}
                        onClick={() => run(() => setFuelMachineActive(m.id!, !m.active), m.active ? `ซ่อน "${m.name}" แล้ว` : `แสดง "${m.name}" แล้ว`)}
                        aria-label={m.active ? `ซ่อน ${m.name}` : `แสดง ${m.name}`}
                        title={m.active ? "ซ่อน" : "แสดง"}
                      >
                        {m.active ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                        disabled={pending}
                        onClick={() => setToDelete(m)}
                        aria-label={`ลบ ${m.name}`}
                        title="ลบ"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>

        {editable && (
          <p className="text-xs text-slate-500">ลบหรือซ่อนเครื่องจักรแล้ว รายการค่าน้ำมันเก่าที่แบ่งให้เครื่องนั้นยังอยู่ครบ</p>
        )}
        {!canEdit && managed && <p className="text-xs text-slate-500">เฉพาะผู้บริหารและฝ่ายบัญชีที่แก้รายชื่อได้</p>}
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="ลบเครื่องจักร"
        message={
          <>
            ต้องการลบ <strong>{toDelete?.name}</strong> ออกจากรายชื่อใช่หรือไม่?
          </>
        }
        onConfirm={() => deleteFuelMachine(toDelete!.id!)}
        onDone={() => router.refresh()}
      />
    </Card>
  );
}
