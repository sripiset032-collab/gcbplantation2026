"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { saveCustomer, type CustomerInput } from "@/app/(app)/customers/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import type { Customer } from "@/lib/customers";

export function customerToInput(c?: Customer | null): CustomerInput {
  return {
    id: c?.id,
    code: c?.code ?? "",
    name: c?.name ?? "",
    phone: c?.phone ?? "",
    address: c?.address ?? "",
    tax_id: c?.tax_id ?? "",
    payment_terms_days: c?.payment_terms_days === null || c?.payment_terms_days === undefined ? "" : String(c.payment_terms_days),
    notes: c?.notes ?? "",
    branches: c?.branches?.length ? c.branches.map((b) => ({ ...b })) : [{ no: 1, name: "สาขา 1", address: "" }],
  };
}

export function CustomerForm({
  initial,
  nextCode,
  onSaved,
  onCancel,
  compact = false,
}: {
  initial: CustomerInput;
  nextCode: string;
  onSaved: (customer: Customer) => void;
  onCancel: () => void;
  /** Quick add inside the delivery form: name + phone only */
  compact?: boolean;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const setBranch = (i: number, patch: Partial<CustomerInput["branches"][number]>) =>
    setV((s) => ({ ...s, branches: s.branches.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const set = (key: keyof CustomerInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setError(null);
    start(async () => {
      const r = await saveCustomer(v);
      if (r.ok) onSaved(r.customer);
      else setError(r.error);
    });
  }

  const fields = (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {!compact && (
          <Field label="รหัสลูกค้า" htmlFor="cus-code" hint={v.id ? undefined : `ว่างไว้ = ${nextCode}`}>
            <input id="cus-code" value={v.code} onChange={set("code")} maxLength={12} className={`${inputClass} uppercase`} placeholder={nextCode} />
          </Field>
        )}
        <Field label="ชื่อลูกค้า" htmlFor="cus-name" required className={compact ? "sm:col-span-2" : "sm:col-span-2"}>
          <input id="cus-name" value={v.name} onChange={set("name")} className={inputClass} placeholder="เช่น คุณสมชาย ใจดี / บจก. ..." autoFocus={compact} />
        </Field>
        <Field label="เบอร์โทร" htmlFor="cus-phone">
          <input id="cus-phone" type="tel" value={v.phone} onChange={set("phone")} className={inputClass} />
        </Field>
      </div>
      {!compact && (
        <>
          <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium text-slate-700">
              ที่อยู่ <span className="font-normal text-slate-500">· มีได้หลายสาขา เลือกสาขาได้ตอนบันทึกการส่งมอบ</span>
            </legend>
            {v.branches.map((b, i) => (
              <div key={i} className="space-y-1.5 rounded-lg bg-slate-50 p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    aria-label={`ชื่อสาขาที่ ${i + 1}`}
                    value={b.name}
                    onChange={(e) => setBranch(i, { name: e.target.value })}
                    className={`${inputClass} h-9 max-w-56`}
                    placeholder={`สาขา ${i + 1}`}
                  />
                  {v.branches.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setV((s) => ({ ...s, branches: s.branches.filter((_, j) => j !== i) }))}
                      className="ml-auto grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`ลบ ${b.name || `สาขา ${i + 1}`}`}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
                <textarea
                  aria-label={`ที่อยู่ ${b.name || `สาขา ${i + 1}`}`}
                  rows={2}
                  value={b.address}
                  onChange={(e) => setBranch(i, { address: e.target.value })}
                  className={inputClass}
                  placeholder="บ้านเลขที่ ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() => setV((s) => ({ ...s, branches: [...s.branches, { no: s.branches.length + 1, name: `สาขา ${s.branches.length + 1}`, address: "" }] }))}
              className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline"
            >
              <Plus className="size-4" aria-hidden /> เพิ่มที่อยู่สาขา
            </button>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="เลขประจำตัวผู้เสียภาษี" htmlFor="cus-tax" hint="ไม่บังคับ">
              <input id="cus-tax" inputMode="numeric" value={v.tax_id} onChange={set("tax_id")} className={inputClass} />
            </Field>
            <Field label="เครดิต (วัน)" htmlFor="cus-terms" hint="ว่างไว้ = ใช้ค่าในหน้าตั้งค่า">
              <input id="cus-terms" inputMode="numeric" value={v.payment_terms_days} onChange={set("payment_terms_days")} className={inputClass} />
            </Field>
          </div>
          <Field label="หมายเหตุ" htmlFor="cus-notes" hint="เช่น One-time customer, ชำระเงินสด">
            <input id="cus-notes" value={v.notes} onChange={set("notes")} className={inputClass} />
          </Field>
        </>
      )}
      <FormError message={error} />
    </>
  );

  if (compact) {
    return (
      <div
        className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4"
        onKeyDown={(e) => {
          // Enter adds the customer instead of submitting the delivery form around it
          if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
            e.preventDefault();
            submit(e as unknown as FormEvent);
          }
        }}
      >
        <p className="text-sm font-medium text-emerald-900">เพิ่มลูกค้าใหม่ (รหัส {nextCode})</p>
        {fields}
        <div className="flex gap-2">
          <Button type="button" onClick={(e) => submit(e as unknown as FormEvent)} pending={pending}>
            เพิ่มลูกค้า
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {fields}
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

/** Next automatic code, e.g. C008 (the database assigns the real one). */
export function nextCustomerCode(customers: { code: string }[]): string {
  const max = customers.reduce((m, c) => {
    const n = /^C(\d+)$/.exec(c.code)?.[1];
    return n ? Math.max(m, Number(n)) : m;
  }, 0);
  return `C${String(max + 1).padStart(3, "0")}`;
}
