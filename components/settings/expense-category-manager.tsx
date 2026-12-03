"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  addExpenseCategory,
  deleteExpenseCategory,
  moveExpenseCategory,
  renameExpenseCategory,
  setExpenseCategoryActive,
} from "@/app/(app)/settings/category-actions";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, FormError, inputClass } from "@/components/ui/form";
import type { ExpenseCategory } from "@/lib/expense-categories";
import type { ActionResult } from "@/lib/errors";

export interface CategoryRow extends ExpenseCategory {
  /** Number of expense records using this category */
  used: number;
}

const iconBtn =
  "grid size-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-emerald-700";

export function ExpenseCategoryManager({
  categories,
  managed,
  canEdit,
}: {
  categories: CategoryRow[];
  managed: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [toDelete, setToDelete] = useState<CategoryRow | null>(null);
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
    run(() => addExpenseCategory(name), `เพิ่มหมวด "${name}" แล้ว`, () => setNewName(""));
  }

  function saveRename(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { id, name } = editing;
    run(() => renameExpenseCategory(id, name), "เปลี่ยนชื่อแล้ว รายการค่าใช้จ่ายเดิมในหมวดนี้เปลี่ยนชื่อตามให้อัตโนมัติ", () => setEditing(null));
  }

  return (
    <Card
      title="หมวดค่าใช้จ่าย"
      description="หมวดที่ให้เลือกในหน้าบันทึกค่าใช้จ่าย และใช้แยกต้นทุนในแดชบอร์ด"
    >
      <div className="space-y-4">
        {!managed && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ตอนนี้ใช้ 6 หมวดมาตรฐานอยู่ ถ้าต้องการเพิ่มหรือแก้หมวด ให้รัน SQL ขั้นที่ 12 (step12-expense-categories.sql) ใน Supabase ก่อน
          </p>
        )}

        {editable && (
          <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="new-category" className="sr-only">
              ชื่อหมวดใหม่
            </label>
            <input
              id="new-category"
              value={newName}
              maxLength={60}
              placeholder="ชื่อหมวดใหม่ เช่น ค่ายาฆ่าหญ้า"
              onChange={(e) => setNewName(e.target.value)}
              className={inputClass}
            />
            <Button type="submit" pending={pending} disabled={!newName.trim()} className="shrink-0">
              <Plus className="size-4" aria-hidden /> เพิ่มหมวด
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
          {categories.map((c, i) => (
            <li key={c.id ?? c.name} className="flex items-center gap-2 px-3 py-2">
              {editing?.id === c.id && c.id ? (
                <form onSubmit={saveRename} className="flex min-w-0 flex-1 items-center gap-1">
                  <label htmlFor={`rename-${c.id}`} className="sr-only">
                    ชื่อหมวด
                  </label>
                  <input
                    id={`rename-${c.id}`}
                    autoFocus
                    value={editing.name}
                    maxLength={60}
                    onChange={(e) => setEditing({ id: c.id!, name: e.target.value })}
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
                    <p className={c.active ? "truncate font-medium text-slate-900" : "truncate font-medium text-slate-400 line-through"}>
                      {c.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {c.used > 0 ? `${c.used.toLocaleString("th-TH")} รายการ` : "ยังไม่มีรายการ"}
                      {!c.active && " · ซ่อนอยู่ (ไม่แสดงในฟอร์ม)"}
                    </p>
                  </div>
                  {editable && c.id && (
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={pending || i === 0}
                        onClick={() => run(() => moveExpenseCategory(c.id!, -1))}
                        aria-label={`เลื่อน ${c.name} ขึ้น`}
                      >
                        <ArrowUp className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={pending || i === categories.length - 1}
                        onClick={() => run(() => moveExpenseCategory(c.id!, 1))}
                        aria-label={`เลื่อน ${c.name} ลง`}
                      >
                        <ArrowDown className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={pending}
                        onClick={() => setEditing({ id: c.id!, name: c.name })}
                        aria-label={`แก้ชื่อ ${c.name}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={pending}
                        onClick={() => run(() => setExpenseCategoryActive(c.id!, !c.active), c.active ? `ซ่อน "${c.name}" แล้ว` : `แสดง "${c.name}" แล้ว`)}
                        aria-label={c.active ? `ซ่อน ${c.name}` : `แสดง ${c.name}`}
                        title={c.active ? "ซ่อน" : "แสดง"}
                      >
                        {c.active ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                        disabled={pending || c.used > 0}
                        onClick={() => setToDelete(c)}
                        aria-label={`ลบ ${c.name}`}
                        title={c.used > 0 ? "มีรายการใช้อยู่ ลบไม่ได้ ใช้ซ่อนแทน" : "ลบ"}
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
          <p className="text-xs text-slate-500">
            แก้ชื่อแล้วรายการเดิมเปลี่ยนตามให้ · หมวดที่มีรายการแล้วลบไม่ได้ ให้กดรูปตา (ซ่อน) แทน รายการเก่ายังอยู่ครบ
          </p>
        )}
        {!canEdit && managed && <p className="text-xs text-slate-500">เฉพาะผู้บริหารและฝ่ายบัญชีที่แก้หมวดได้</p>}
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="ลบหมวดค่าใช้จ่าย"
        message={
          <>
            ต้องการลบหมวด <strong>{toDelete?.name}</strong> ใช่หรือไม่?
          </>
        }
        onConfirm={() => deleteExpenseCategory(toDelete!.id!)}
        onDone={() => router.refresh()}
      />
    </Card>
  );
}
