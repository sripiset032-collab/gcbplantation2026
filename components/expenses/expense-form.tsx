"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Camera, FileText, LoaderCircle, Trash2 } from "lucide-react";
import { saveExpense, type ExpenseInput } from "@/app/(app)/expenses/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { STAGES } from "@/lib/constants";
import { compressImage, formatFileSize } from "@/lib/image-compression";
import { uploadEvidence } from "@/lib/storage";
import type { ExpenseFormOptions } from "@/lib/expenses";

export const OVERHEAD = "__overhead";

interface Receipt {
  file: File;
  preview: string | null;
  originalSize: number;
}

export function ExpenseForm({
  initial,
  options,
  onDone,
  onCancel,
}: {
  initial: ExpenseInput;
  options: ExpenseFormOptions;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ExpenseInput>(initial);
  const [subPlotChoice, setSubPlotChoice] = useState(initial.id ? (initial.sub_plot_id ?? OVERHEAD) : (initial.sub_plot_id ?? ""));
  const [amountText, setAmountText] = useState(initial.amount ? String(initial.amount) : "");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const subPlots = useMemo(
    () => options.subPlots.filter((s) => s.plantId === values.plant_id),
    [options.subPlots, values.plant_id],
  );

  useEffect(
    () => () => {
      if (receipt?.preview) URL.revokeObjectURL(receipt.preview);
    },
    [receipt],
  );

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.type === "application/pdf") {
      setReceipt({ file, preview: null, originalSize: file.size });
      return;
    }
    setCompressing(true);
    try {
      const compressed = await compressImage(file);
      setReceipt({ file: compressed, preview: URL.createObjectURL(compressed), originalSize: file.size });
    } finally {
      setCompressing(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!subPlotChoice) {
      setError("กรุณาเลือกแปลงย่อย หรือ “ส่วนกลาง Plant”");
      return;
    }
    const amount = Number(amountText.replace(/,/g, ""));
    startTransition(async () => {
      let receiptUrl = values.receipt_url;
      if (receipt) {
        setPhase("uploading");
        try {
          receiptUrl = await uploadEvidence(receipt.file, "receipts");
        } catch (err) {
          setPhase("idle");
          setError(err instanceof Error ? err.message : "อัปโหลดใบเสร็จไม่สำเร็จ");
          return;
        }
      }
      setPhase("saving");
      const result = await saveExpense({
        ...values,
        sub_plot_id: subPlotChoice === OVERHEAD ? null : subPlotChoice,
        amount,
        receipt_url: receiptUrl,
      });
      setPhase("idle");
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  const existingIsPdf = !receipt && values.receipt_url?.toLowerCase().endsWith(".pdf");
  const preview = receipt ? receipt.preview : existingIsPdf ? null : values.receipt_url;
  const hasReceipt = Boolean(receipt || values.receipt_url);

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="วันที่" htmlFor="exp-date" required>
          <input
            id="exp-date"
            type="date"
            required
            value={values.expense_date}
            onChange={(e) => setValues((v) => ({ ...v, expense_date: e.target.value }))}
            className={inputClass}
          />
        </Field>
        <Field label="จำนวนเงิน (บาท)" htmlFor="exp-amount" required>
          <input
            id="exp-amount"
            required
            inputMode="decimal"
            pattern="[0-9,]*\.?[0-9]{0,2}"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            className={`${inputClass} text-right text-base font-semibold tabular-nums`}
            placeholder="0.00"
          />
        </Field>
        <Field label="Plant" htmlFor="exp-plant" required>
          <select
            id="exp-plant"
            required
            value={values.plant_id}
            onChange={(e) => {
              setValues((v) => ({ ...v, plant_id: e.target.value }));
              setSubPlotChoice("");
            }}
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
        <Field label="แปลงย่อย / ส่วนกลาง" htmlFor="exp-subplot" required>
          <select
            id="exp-subplot"
            required
            value={subPlotChoice}
            onChange={(e) => setSubPlotChoice(e.target.value)}
            className={inputClass}
            disabled={!values.plant_id}
          >
            <option value="" disabled>
              เลือกแปลงย่อย
            </option>
            <option value={OVERHEAD}>ส่วนกลาง Plant (ไม่ผูกกับแปลงย่อย)</option>
            {subPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="หมวดค่าใช้จ่าย" htmlFor="exp-category" required>
          <select
            id="exp-category"
            required
            value={values.category}
            onChange={(e) => setValues((v) => ({ ...v, category: e.target.value }))}
            className={inputClass}
          >
            <option value="" disabled>
              เลือกหมวด
            </option>
            {(options.categories.includes(initial.category) || !initial.category
              ? options.categories
              : [...options.categories, initial.category]
            ).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ขั้นตอน" htmlFor="exp-stage">
          <select
            id="exp-stage"
            value={values.stage_name ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, stage_name: e.target.value || null }))}
            className={inputClass}
          >
            <option value="">ไม่ระบุ</option>
            {STAGES.map((s, i) => (
              <option key={s} value={s}>
                {i + 1}. {s}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="รายละเอียด" htmlFor="exp-desc">
        <input
          id="exp-desc"
          value={values.description}
          onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
          className={inputClass}
          placeholder="เช่น ดีเซล 200 ลิตร, ค่าแรง 5 คน x 2 วัน"
        />
      </Field>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">รูปใบเสร็จ / สลิป</p>
        {hasReceipt ? (
          <div className="flex items-start gap-3">
            {preview ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={preview} alt="ตัวอย่างใบเสร็จ" className="size-24 rounded-lg border border-slate-200 object-cover" />
            ) : (
              <span className="grid size-24 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                <FileText className="size-8" aria-hidden />
              </span>
            )}
            <div className="space-y-2 text-xs text-slate-500">
              {receipt && receipt.file.size < receipt.originalSize && (
                <p>
                  ลดขนาดจาก {formatFileSize(receipt.originalSize)} เหลือ {formatFileSize(receipt.file.size)}
                </p>
              )}
              {receipt?.file.type === "application/pdf" && <p>ไฟล์ PDF ({formatFileSize(receipt.file.size)})</p>}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <Camera className="size-4" aria-hidden /> เปลี่ยนไฟล์
                  <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    setValues((v) => ({ ...v, receipt_url: null }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="size-4" aria-hidden /> เอาออก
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
            <span className="font-medium">{compressing ? "กำลังย่อขนาดรูป…" : "ถ่ายรูปใบเสร็จ หรือเลือกไฟล์ (รูป / PDF)"}</span>
            <span className="text-xs text-slate-400">รูปจะถูกย่อขนาดอัตโนมัติก่อนอัปโหลด</span>
            <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        )}
      </div>

      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending} disabled={compressing}>
          {phase === "uploading" ? "กำลังอัปโหลดใบเสร็จ…" : phase === "saving" ? "กำลังบันทึก…" : "บันทึกค่าใช้จ่าย"}
        </Button>
      </FormActions>
    </form>
  );
}
