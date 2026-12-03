"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { saveDelivery, type DeliveryInput } from "@/app/(app)/deliveries/actions";
import { FileAttach, type PickedFile } from "@/components/ui/file-attach";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import type { DeliveriesData } from "@/lib/deliveries";
import { PRODUCTS } from "@/lib/constants";
import { formatBahtExact } from "@/lib/format";
import { uploadEvidence } from "@/lib/storage";

const toNumber = (s: string) => Number(s.replace(/,/g, ""));

export function DeliveryForm({
  initial,
  form,
  customers,
  onSaved,
  onCancel,
}: {
  initial: DeliveryInput;
  form: DeliveriesData["form"];
  customers: DeliveriesData["customers"];
  onSaved: (id: string, dnNumber: string) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<DeliveryInput>(initial);
  const [weightText, setWeightText] = useState(initial.net_weight_tons ? String(initial.net_weight_tons) : "");
  const [priceText, setPriceText] = useState(initial.price_per_ton ? String(initial.price_per_ton) : "");
  const [ticket, setTicket] = useState<PickedFile | null>(null);
  const [po, setPo] = useState<PickedFile | null>(null);
  const [busyFiles, setBusyFiles] = useState(0);
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const subPlots = useMemo(() => form.subPlots.filter((s) => s.plantId === values.plant_id), [form.subPlots, values.plant_id]);
  const total = (toNumber(weightText) || 0) * (toNumber(priceText) || 0);
  const set = (patch: Partial<DeliveryInput>) => setValues((v) => ({ ...v, ...patch }));
  const busy = (b: boolean) => setBusyFiles((n) => n + (b ? 1 : -1));

  // Last price this customer paid for this product (falls back to any product)
  function lastPrice(name: string, product: string) {
    const exact = customers.find((c) => c.name === name && c.product === product);
    return exact?.lastPrice ?? customers.find((c) => c.name === name)?.lastPrice ?? 0;
  }

  function onCustomer(name: string) {
    set({ customer_name: name });
    const price = lastPrice(name, values.product);
    if (!priceText && price > 0) setPriceText(String(price));
  }

  function onProduct(product: string) {
    const prevAuto = lastPrice(values.customer_name, values.product);
    set({ product });
    const next = customers.find((c) => c.name === values.customer_name && c.product === product)?.lastPrice ?? 0;
    // replace the price only if it is empty or was filled in automatically
    if (next > 0 && (!priceText || toNumber(priceText) === prevAuto)) setPriceText(String(next));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      let ticketUrl = values.weighbridge_ticket_url;
      let poUrl = values.po_document_url;
      try {
        if (ticket || po) setPhase("uploading");
        if (ticket) ticketUrl = await uploadEvidence(ticket.file, "tickets");
        if (po) poUrl = await uploadEvidence(po.file, "po-docs");
      } catch (err) {
        setPhase("idle");
        setError(err instanceof Error ? err.message : "อัปโหลดไฟล์ไม่สำเร็จ");
        return;
      }
      setPhase("saving");
      const result = await saveDelivery({
        ...values,
        net_weight_tons: toNumber(weightText),
        price_per_ton: toNumber(priceText),
        weighbridge_ticket_url: ticketUrl,
        po_document_url: poUrl,
      });
      setPhase("idle");
      if (result.ok) onSaved(result.id, result.dnNumber);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="วันที่ส่งมอบ" htmlFor="dl-date" required>
          <input id="dl-date" type="date" required value={values.delivery_date} onChange={(e) => set({ delivery_date: e.target.value })} className={inputClass} />
        </Field>
        <Field label="ทะเบียนรถ" htmlFor="dl-plate">
          <input id="dl-plate" value={values.truck_plate} onChange={(e) => set({ truck_plate: e.target.value })} className={inputClass} placeholder="เช่น 80-1234 สระบุรี" />
        </Field>
        <Field label="Plant" htmlFor="dl-plant" required>
          <select id="dl-plant" required value={values.plant_id} onChange={(e) => set({ plant_id: e.target.value, sub_plot_id: "" })} className={inputClass}>
            <option value="" disabled>
              เลือก Plant
            </option>
            {form.plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="แปลงย่อย" htmlFor="dl-subplot" required>
          <select id="dl-subplot" required value={values.sub_plot_id} onChange={(e) => set({ sub_plot_id: e.target.value })} className={inputClass} disabled={!values.plant_id}>
            <option value="" disabled>
              {subPlots.length ? "เลือกแปลงย่อย" : "Plant นี้ยังไม่มีแปลงย่อย"}
            </option>
            {subPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ชื่อลูกค้า" htmlFor="dl-customer" required className="sm:col-span-2" hint={customers.length ? "เลือกจากรายชื่อเดิมได้ ระบบจะใส่ราคาล่าสุดให้" : undefined}>
          <input id="dl-customer" required list="dl-customers" value={values.customer_name} onChange={(e) => onCustomer(e.target.value)} className={inputClass} />
          <datalist id="dl-customers">
            {Array.from(new Set(customers.map((c) => c.name))).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 block text-sm font-medium text-slate-700">
            สินค้า<span className="ml-0.5 text-rose-600">*</span>
          </legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="สินค้า">
            {PRODUCTS.map((p) => (
              <label
                key={p}
                className={`flex cursor-pointer items-center justify-center rounded-lg border px-2 py-2.5 text-sm font-medium transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-emerald-600 ${
                  values.product === p ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-100" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <input type="radio" name="dl-product" value={p} checked={values.product === p} onChange={() => onProduct(p)} className="sr-only" />
                {p}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="น้ำหนักสุทธิ (ตัน)" htmlFor="dl-weight" required>
          <input id="dl-weight" required inputMode="decimal" pattern="[0-9,]*\.?[0-9]{0,3}" value={weightText} onChange={(e) => setWeightText(e.target.value)} className={`${inputClass} text-right tabular-nums`} placeholder="0.000" />
        </Field>
        <Field label="ราคาต่อตัน (บาท)" htmlFor="dl-price" required>
          <input id="dl-price" required inputMode="decimal" pattern="[0-9,]*\.?[0-9]{0,2}" value={priceText} onChange={(e) => setPriceText(e.target.value)} className={`${inputClass} text-right tabular-nums`} placeholder="0.00" />
        </Field>
      </div>

      <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3">
        <span className="text-sm text-emerald-900">ยอดเงินรวม</span>
        <span className="text-xl font-semibold tabular-nums text-emerald-800">{formatBahtExact(total)}</span>
      </div>

      <FileAttach
        label="รูปใบชั่งน้ำหนัก"
        emptyText="ถ่ายรูปใบชั่ง หรือเลือกไฟล์"
        allowPdf
        existingUrl={values.weighbridge_ticket_url}
        picked={ticket}
        onPick={setTicket}
        onClear={() => {
          setTicket(null);
          set({ weighbridge_ticket_url: null });
        }}
        onBusyChange={busy}
      />

      <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium text-slate-700">ใบสั่งซื้อ PO (ถ้ามี)</legend>
        <Field label="เลขที่ PO" htmlFor="dl-po">
          <input id="dl-po" value={values.po_number} onChange={(e) => set({ po_number: e.target.value })} className={inputClass} placeholder="เช่น PO-2569-0012 หรือเว้นว่างถ้ายังไม่มี" />
        </Field>
        <FileAttach
          label="แนบ PO / รูปคำสั่งซื้อจากไลน์"
          emptyText="แนบไฟล์ PO หรือรูปแคปแชทสั่งซื้อจาก LINE"
          allowPdf
          existingUrl={values.po_document_url}
          picked={po}
          onPick={setPo}
          onClear={() => {
            setPo(null);
            set({ po_document_url: null });
          }}
          onBusyChange={busy}
        />
        <p className="text-xs text-slate-500">ใส่ทั้งเลขที่ PO และไฟล์หลักฐานแล้ว สถานะจะเปลี่ยนเป็น “แนบ PO เรียบร้อย” อัตโนมัติ</p>
      </fieldset>

      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending} disabled={busyFiles > 0}>
          {phase === "uploading" ? "กำลังอัปโหลดไฟล์…" : phase === "saving" ? "กำลังบันทึก…" : "บันทึกการส่งมอบ"}
        </Button>
      </FormActions>
    </form>
  );
}
