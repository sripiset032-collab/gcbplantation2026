"use client";

import { useState, useTransition, type FormEvent } from "react";
import { updatePo } from "@/app/(app)/deliveries/actions";
import { FileAttach, type PickedFile } from "@/components/ui/file-attach";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { PO_STATUSES } from "@/lib/constants";
import type { DeliveryItem } from "@/lib/deliveries";
import { formatBahtExact, formatNumber, formatThaiShortDate } from "@/lib/format";
import { uploadEvidence } from "@/lib/storage";

export function PoUpdateForm({ delivery, onDone, onCancel }: { delivery: DeliveryItem; onDone: () => void; onCancel: () => void }) {
  const [poNumber, setPoNumber] = useState(delivery.poNumber ?? "");
  const [existingUrl, setExistingUrl] = useState<string | null>(delivery.poDocumentUrl);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [status, setStatus] = useState(delivery.poStatus);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const willHaveProof = Boolean(poNumber.trim() && (picked || existingUrl));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      let url = existingUrl;
      if (picked) {
        try {
          url = await uploadEvidence(picked.file, "po-docs");
        } catch (err) {
          setError(err instanceof Error ? err.message : "อัปโหลดไฟล์ไม่สำเร็จ");
          return;
        }
      }
      // A pending delivery with full proof moves to "แนบ PO เรียบร้อย" (the database enforces the same rule)
      const nextStatus = status === "รอหลักฐาน PO" && poNumber.trim() && url ? "แนบ PO เรียบร้อย" : status;
      const result = await updatePo({ id: delivery.id, po_number: poNumber, po_document_url: url, po_status: nextStatus });
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-slate-50 p-3 text-sm">
        <dt className="text-slate-500">เลขที่ใบส่งของ</dt>
        <dd className="font-medium text-slate-900">{delivery.dnNumber}</dd>
        <dt className="text-slate-500">ลูกค้า</dt>
        <dd className="text-slate-900">{delivery.customerName}</dd>
        <dt className="text-slate-500">วันที่ / น้ำหนัก</dt>
        <dd className="text-slate-900">
          {delivery.product} · {formatThaiShortDate(delivery.deliveryDate)} · {formatNumber(delivery.netWeightTons)} ตัน
        </dd>
        <dt className="text-slate-500">ยอดเงิน</dt>
        <dd className="font-semibold tabular-nums text-slate-900">{formatBahtExact(delivery.totalAmount)}</dd>
      </dl>
      <Field label="เลขที่ PO" htmlFor="po-number" required>
        <input id="po-number" required value={poNumber} onChange={(e) => setPoNumber(e.target.value)} className={inputClass} />
      </Field>
      <FileAttach
        label="แนบ PO / รูปคำสั่งซื้อจากไลน์"
        emptyText="แนบไฟล์ PO หรือรูปแคปแชทสั่งซื้อจาก LINE"
        allowPdf
        existingUrl={existingUrl}
        picked={picked}
        onPick={setPicked}
        onClear={() => {
          setPicked(null);
          setExistingUrl(null);
        }}
        onBusyChange={setCompressing}
      />
      <Field
        label="สถานะ PO"
        htmlFor="po-status"
        hint={status === "รอหลักฐาน PO" && willHaveProof ? "จะเปลี่ยนเป็น “แนบ PO เรียบร้อย” อัตโนมัติเมื่อบันทึก" : undefined}
      >
        <select id="po-status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
          {PO_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending} disabled={compressing}>
          บันทึก PO
        </Button>
      </FormActions>
    </form>
  );
}
