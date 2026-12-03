"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { saveDocumentSettings } from "@/app/(app)/settings/actions";
import { Card } from "@/components/ui/card";
import { Button, Field, FormError, inputClass } from "@/components/ui/form";
import type { DocumentSettings } from "@/lib/document-settings";

export function DocumentSettingsForm({ initial, canEdit }: { initial: DocumentSettings; canEdit: boolean }) {
  const router = useRouter();
  const [v, setV] = useState({ ...initial, payment_terms_days: String(initial.payment_terms_days) });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const field = (key: keyof typeof v) => ({
    id: `doc-${key}`,
    value: v[key],
    disabled: !canEdit,
    className: inputClass,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setV((s) => ({ ...s, [key]: e.target.value }));
      setSaved(false);
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await saveDocumentSettings({ ...v, payment_terms_days: Number(v.payment_terms_days) });
      if (!r.ok) return setError(r.error);
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <Card title="หัวเอกสารและบัญชีรับเงิน" description="ข้อมูลที่พิมพ์ในใบส่งสินค้า / ใบรับสินค้า">
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ชื่อบริษัท (ไทย)" htmlFor="doc-company_name_th" required>
            <input {...field("company_name_th")} />
          </Field>
          <Field label="ชื่อบริษัท (อังกฤษ)" htmlFor="doc-company_name_en">
            <input {...field("company_name_en")} />
          </Field>
          <Field label="กำหนดชำระเงิน (วันหลังส่งสินค้า)" htmlFor="doc-payment_terms_days" hint="ใช้ตั้งวันครบกำหนดอัตโนมัติ แก้รายใบได้ในฟอร์มส่งมอบ">
            <input {...field("payment_terms_days")} inputMode="numeric" pattern="[0-9]*" />
          </Field>
        </div>
        <fieldset className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-semibold text-slate-800">ช่องทางการชำระเงิน (โอนเข้าบัญชี)</legend>
          <Field label="ธนาคาร" htmlFor="doc-bank_name">
            <input {...field("bank_name")} />
          </Field>
          <Field label="สาขา" htmlFor="doc-bank_branch">
            <input {...field("bank_branch")} />
          </Field>
          <Field label="เลขที่บัญชี" htmlFor="doc-bank_account_no">
            <input {...field("bank_account_no")} inputMode="numeric" />
          </Field>
          <Field label="ชื่อบัญชี" htmlFor="doc-bank_account_name">
            <input {...field("bank_account_name")} />
          </Field>
        </fieldset>
        <FormError message={error} />
        {saved && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-700">
            <CircleCheck className="size-4" aria-hidden /> บันทึกแล้ว ใบส่งสินค้าที่เปิดหลังจากนี้จะใช้ข้อมูลใหม่
          </p>
        )}
        {canEdit && (
          <Button type="submit" pending={pending} className="w-full sm:w-auto">
            บันทึกหัวเอกสาร
          </Button>
        )}
      </form>
    </Card>
  );
}
