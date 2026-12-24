"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import { saveDelivery, type DeliveryInput } from "@/app/(app)/deliveries/actions";
import { CustomerForm, customerToInput, nextCustomerCode } from "@/components/customers/customer-form";
import { FileAttach, type PickedFile } from "@/components/ui/file-attach";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { RaiInput } from "@/components/ui/rai-input";
import { PRODUCTS } from "@/lib/constants";
import type { Customer } from "@/lib/customers";
import type { DeliveriesData } from "@/lib/deliveries";
import { addDays } from "@/lib/document-settings";
import { formatBahtExact } from "@/lib/format";
import { uploadEvidence } from "@/lib/storage";

const toNumber = (s: string) => Number(s.replace(/,/g, ""));

export function DeliveryForm({
  initial,
  form,
  customers,
  customerList,
  paymentTermsDays,
  cutCosts,
  onSaved,
  onCancel,
}: {
  initial: DeliveryInput;
  form: DeliveriesData["form"];
  /** Last price per customer name + product, for autofill */
  customers: DeliveriesData["customers"];
  customerList: Customer[];
  paymentTermsDays: number;
  cutCosts?: DeliveriesData["cutCosts"];
  onSaved: (id: string, dnNumber: string) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<DeliveryInput>(initial);
  const [weightText, setWeightText] = useState(initial.net_weight_tons ? String(initial.net_weight_tons) : "");
  const [priceText, setPriceText] = useState(initial.price_per_ton ? String(initial.price_per_ton) : "");
  const [amountText, setAmountText] = useState(initial.payment_amount === null ? "" : String(initial.payment_amount));
  const [list, setList] = useState<Customer[]>(customerList);
  const [adding, setAdding] = useState(false);
  const [dueTouched, setDueTouched] = useState(Boolean(initial.id));
  const [ticket, setTicket] = useState<PickedFile | null>(null);
  const [ticket2, setTicket2] = useState<PickedFile | null>(null);
  const [photo, setPhoto] = useState<PickedFile | null>(null);
  const [po, setPo] = useState<PickedFile | null>(null);
  const [slip, setSlip] = useState<PickedFile | null>(null);
  const [busyFiles, setBusyFiles] = useState(0);
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const subPlots = useMemo(() => form.subPlots.filter((s) => s.plantId === values.plant_id), [form.subPlots, values.plant_id]);
  // Step 20b: one sale split over several plots (rows of plot + tons); empty = single plot
  const [split, setSplit] = useState<{ sub_plot_id: string; tons: string; rai: string }[]>(
    initial.plots.length > 1 ? initial.plots.map((p) => ({ sub_plot_id: p.sub_plot_id, tons: p.tons === null ? "" : String(p.tons), rai: p.rai == null ? "" : String(p.rai) })) : [],
  );
  // Step 24: ไร่ที่ตัด (ภายใน ไม่แสดงในใบส่งสินค้า)
  const [raiText, setRaiText] = useState(initial.cut_rai == null ? "" : String(initial.cut_rai));
  const splitRai = split.reduce((a, r) => a + (toNumber(r.rai) || 0), 0);
  const splitSum = split.reduce((a, r) => a + (toNumber(r.tons) || 0), 0);
  // Step 65: เว้นตันรายแปลงได้ (แยกชั่งไม่ได้) → ระบบแบ่งน้ำหนักที่เหลือให้
  const splitBlank = split.filter((r) => r.tons.trim() === "").length;
  const splitDiff = Math.round(((toNumber(weightText) || 0) - splitSum) * 1000) / 1000;
  const splitBad = splitBlank ? splitSum > 0 && splitDiff < splitBlank * 0.001 : Math.abs(splitDiff) > 0.001;

  function startSplit() {
    setSplit([
      { sub_plot_id: values.sub_plot_id, tons: "", rai: raiText },
      { sub_plot_id: "", tons: "", rai: "" },
    ]);
  }
  function updateSplit(i: number, patch: Partial<{ sub_plot_id: string; tons: string; rai: string }>) {
    setSplit((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }
  function removeSplit(i: number) {
    setSplit((rows) => {
      const next = rows.filter((_, j) => j !== i);
      if (next.length > 1) return next;
      if (next[0]?.sub_plot_id) set({ sub_plot_id: next[0].sub_plot_id });
      if (next[0]?.rai) setRaiText(next[0].rai);
      return [];
    });
  }
  const total = (toNumber(weightText) || 0) * (toNumber(priceText) || 0);

  // ค่าหญ้า (ภายใน): Plant ที่มีอัตรา SCG ให้เลือกผู้ตัด — ขั้นที่ 20
  const plantInfo = form.plants.find((p) => p.id === values.plant_id);
  const scgRate = plantInfo?.scgRate ?? null;
  const hasCutChoice = scgRate !== null;
  const cutBy = hasCutChoice ? (values.cut_by ?? "วิสาหกิจ") : null;
  const grassRate = cutBy === "SCG" ? scgRate : (plantInfo?.grassRate ?? null);
  // ค่าตัดของวันที่ส่ง: น้ำมันรถตัดวันนั้น ÷ ตันที่ส่งลูกค้าทั้งวัน (รวมใบนี้)
  const cutDay = useMemo(() => {
    const day = cutCosts?.[values.delivery_date];
    const before = day?.tonSource === "delivery" ? day.tons - (initial.id && initial.delivery_date === values.delivery_date ? initial.net_weight_tons : 0) : 0;
    const tons = Math.max(0, before) + (toNumber(weightText) || 0);
    const fuel = day?.fuel ?? 0;
    return { fuel, tons, perTon: fuel > 0 && tons > 0 ? Math.round((fuel / tons) * 100) / 100 : null };
  }, [cutCosts, values.delivery_date, initial, weightText]);
  const set = (patch: Partial<DeliveryInput>) => setValues((v) => ({ ...v, ...patch }));
  const busy = (b: boolean) => setBusyFiles((n) => n + (b ? 1 : -1));
  const selected = list.find((c) => c.id === values.customer_id) ?? null;
  // Old rows saved before the customer list existed keep their typed name
  const legacyName = !values.customer_id && values.customer_name ? values.customer_name : null;
  const hasPayment = Boolean(values.payment_slip_url || values.payment_paid_at || values.payment_ref || initial.payment_amount !== null);

  function dueFor(date: string, customer: Customer | null) {
    return date ? addDays(date, customer?.payment_terms_days ?? paymentTermsDays) : "";
  }

  // Last price this customer paid for this product (falls back to any product)
  function lastPrice(name: string, product: string) {
    const exact = customers.find((c) => c.name === name && c.product === product);
    return exact?.lastPrice ?? customers.find((c) => c.name === name)?.lastPrice ?? 0;
  }

  function chooseCustomer(customer: Customer | null) {
    const branch = customer?.branches[0];
    set({
      customer_id: customer?.id ?? null,
      customer_name: customer?.name ?? "",
      customer_branch: branch?.name ?? "",
      customer_address: branch?.address ?? "",
      ...(dueTouched ? {} : { payment_due_date: dueFor(values.delivery_date, customer) }),
    });
    const price = customer ? lastPrice(customer.name, values.product) : 0;
    if (!priceText && price > 0) setPriceText(String(price));
  }

  function onDate(date: string) {
    set({ delivery_date: date, ...(dueTouched ? {} : { payment_due_date: dueFor(date, selected) }) });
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
    if (!values.customer_id && !legacyName) {
      setError("กรุณาเลือกลูกค้า หรือกด เพิ่มลูกค้าใหม่");
      return;
    }
    const amount = amountText.trim() === "" ? null : toNumber(amountText);
    if (amount !== null && !Number.isFinite(amount)) {
      setError("จำนวนเงินที่โอนไม่ถูกต้อง");
      return;
    }
    if (split.length > 1) {
      if (split.some((r) => !r.sub_plot_id)) return setError("กรุณาเลือกแปลงให้ครบทุกแถว");
      if (new Set(split.map((r) => r.sub_plot_id)).size !== split.length) return setError("เลือกแปลงซ้ำกัน");
      if (split.some((r) => r.tons.trim() !== "" && !(toNumber(r.tons) > 0))) return setError("ตันของแต่ละแปลงต้องมากกว่า 0 หรือเว้นว่างไว้");
      if (splitBlank > 0 && splitDiff < splitBlank * 0.001) return setError("ตันของแปลงที่ใส่ไว้รวมกันเท่ากับหรือเกินน้ำหนักสุทธิ ไม่เหลือให้แปลงที่เว้นไว้");
      if (splitBlank === 0 && Math.abs(splitDiff) > 0.001) return setError(`ตันของแต่ละแปลงรวมกันต้องเท่ากับน้ำหนักสุทธิ (${splitDiff > 0 ? "ยังขาด" : "เกิน"} ${Math.abs(splitDiff).toLocaleString("th-TH", { maximumFractionDigits: 3 })} ตัน)`);
    } else if (!values.sub_plot_id) {
      return setError("กรุณาเลือกแปลงย่อย");
    }
    const raiOf = (t: string) => (t.trim() === "" ? null : toNumber(t));
    if (split.length > 1 ? split.some((r) => r.rai.trim() !== "" && !(toNumber(r.rai) >= 0)) : raiText.trim() !== "" && !(toNumber(raiText) >= 0))
      return setError("จำนวนไร่ที่ตัดต้องเป็นตัวเลข");
    const plots = split.length > 1 ? split.map((r) => ({ sub_plot_id: r.sub_plot_id, tons: r.tons.trim() === "" ? null : toNumber(r.tons), rai: raiOf(r.rai) })) : [];
    const cutRai = split.length > 1 ? (split.some((r) => r.rai.trim() !== "") ? Math.round(splitRai * 100) / 100 : null) : raiOf(raiText);
    const mainPlot = plots.length ? [...plots].sort((a, b) => (b.tons ?? 0) - (a.tons ?? 0))[0].sub_plot_id : values.sub_plot_id;
    startTransition(async () => {
      let ticketUrl = values.weighbridge_ticket_url;
      let ticketUrl2 = values.weighbridge_ticket_url_2;
      let photoUrl = values.delivery_photo_url;
      let poUrl = values.po_document_url;
      let slipUrl = values.payment_slip_url;
      try {
        if (ticket || ticket2 || photo || po || slip) setPhase("uploading");
        if (ticket) ticketUrl = await uploadEvidence(ticket.file, "tickets");
        if (ticket2) ticketUrl2 = await uploadEvidence(ticket2.file, "tickets");
        if (photo) photoUrl = await uploadEvidence(photo.file, "tickets");
        if (po) poUrl = await uploadEvidence(po.file, "po-docs");
        if (slip) slipUrl = await uploadEvidence(slip.file, "receipts");
      } catch (err) {
        setPhase("idle");
        setError(err instanceof Error ? err.message : "อัปโหลดไฟล์ไม่สำเร็จ");
        return;
      }
      setPhase("saving");
      const result = await saveDelivery({
        ...values,
        cut_by: cutBy,
        plots,
        cut_rai: cutRai,
        sub_plot_id: mainPlot,
        net_weight_tons: toNumber(weightText),
        price_per_ton: toNumber(priceText),
        weighbridge_ticket_url: ticketUrl,
        weighbridge_ticket_url_2: ticketUrl2,
        delivery_photo_url: photoUrl,
        po_document_url: poUrl,
        payment_slip_url: slipUrl,
        payment_amount: amount,
      });
      setPhase("idle");
      if (result.ok) onSaved(result.id, result.dnNumber);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ลูกค้า" htmlFor="dl-customer" required className="sm:col-span-2" hint={selected?.phone ? `โทร ${selected.phone}` : undefined}>
          <div className="flex gap-2">
            <select
              id="dl-customer"
              value={values.customer_id ?? (legacyName ? "__legacy" : "")}
              onChange={(e) => chooseCustomer(list.find((c) => c.id === e.target.value) ?? null)}
              className={`${inputClass} min-w-0 flex-1`}
            >
              <option value="" disabled>
                {list.length ? "เลือกลูกค้า" : "ยังไม่มีลูกค้า กด เพิ่มใหม่"}
              </option>
              {legacyName && <option value="__legacy">{legacyName} (ยังไม่อยู่ในทะเบียน)</option>}
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
            <Button type="button" variant="secondary" onClick={() => setAdding((a) => !a)} aria-expanded={adding} className="shrink-0 px-3">
              <UserPlus className="size-4" aria-hidden /> <span className="hidden sm:inline">เพิ่มใหม่</span>
              <span className="sr-only sm:hidden">เพิ่มลูกค้าใหม่</span>
            </Button>
          </div>
        </Field>
        {adding && (
          <div className="sm:col-span-2">
            <CustomerForm
              compact
              initial={customerToInput(null)}
              nextCode={nextCustomerCode(list)}
              onCancel={() => setAdding(false)}
              onSaved={(c) => {
                setList((l) => [...l, c].sort((a, b) => a.code.localeCompare(b.code)));
                setAdding(false);
                chooseCustomer(c);
              }}
            />
          </div>
        )}
        {selected && selected.branches.length === 0 && !adding && (
          <p className="text-sm text-slate-500 sm:col-span-2">
            ลูกค้ารายนี้ยังไม่มีที่อยู่สาขา ·{" "}
            <a href={`/customers?focus=${selected.id}`} target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:underline">
              เพิ่มสาขา/ที่อยู่ที่หน้าจัดการลูกค้า
            </a>{" "}
            แล้วเปิดฟอร์มนี้ใหม่
          </p>
        )}
        {selected && selected.branches.length > 0 && (
          <Field label="สาขา / ที่อยู่จัดส่ง" htmlFor="dl-branch" className="sm:col-span-2" hint={values.customer_address || undefined}>
            <select
              id="dl-branch"
              value={values.customer_branch}
              onChange={(e) => {
                const b = selected.branches.find((x) => x.name === e.target.value);
                set({ customer_branch: b?.name ?? "", customer_address: b?.address ?? "" });
              }}
              className={inputClass}
            >
              <option value="">ไม่ระบุสาขา</option>
              {values.customer_branch && !selected.branches.some((b) => b.name === values.customer_branch) && (
                <option value={values.customer_branch}>{values.customer_branch} (ตามเอกสารเดิม)</option>
              )}
              {selected.branches.map((b) => (
                <option key={b.no} value={b.name}>
                  {b.name} · {b.address.length > 60 ? `${b.address.slice(0, 60)}…` : b.address}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="วันที่ส่งมอบ" htmlFor="dl-date" required>
          <input id="dl-date" type="date" required value={values.delivery_date} onChange={(e) => onDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="ทะเบียนรถ" htmlFor="dl-plate">
          <input id="dl-plate" value={values.truck_plate} onChange={(e) => set({ truck_plate: e.target.value })} className={inputClass} placeholder="เช่น 80-1234 สระบุรี" />
        </Field>
        <Field label="Plant" htmlFor="dl-plant" required>
          <select id="dl-plant" required value={values.plant_id} onChange={(e) => {
              set({ plant_id: e.target.value, sub_plot_id: "" });
              setSplit([]);
            }} className={inputClass}>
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
        {split.length === 0 ? (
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
            {subPlots.length > 1 && (
              <button type="button" onClick={startSplit} className="mt-1 text-xs font-medium text-emerald-700 hover:underline">
                + หญ้ารถนี้มาจากหลายแปลง
              </button>
            )}
          </Field>
        ) : (
          <fieldset className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-medium text-slate-700">
              แปลงย่อย (หลายแปลง)<span className="ml-0.5 text-rose-600">*</span>{" "}
              <span className="font-normal text-slate-500">· ใช้ภายใน ใบส่งสินค้าลูกค้าไม่เห็นชื่อแปลง</span>
            </legend>
            {split.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 border-b border-emerald-100 pb-2 last:border-0">
                <select
                  aria-label={`แปลงที่ ${i + 1}`}
                  value={r.sub_plot_id}
                  onChange={(e) => updateSplit(i, { sub_plot_id: e.target.value })}
                  className={`${inputClass} min-w-0 flex-1 basis-0`}
                >
                  <option value="" disabled>
                    เลือกแปลง
                  </option>
                  {subPlots.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.id !== r.sub_plot_id && split.some((x) => x.sub_plot_id === s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <div className="w-28 shrink-0">
                  <input
                    aria-label={`ตันของแปลงที่ ${i + 1} (ไม่บังคับ)`}
                    inputMode="decimal"
                    value={r.tons}
                    onChange={(e) => updateSplit(i, { tons: e.target.value })}
                    className={`${inputClass} text-right tabular-nums`}
                    placeholder="ตัน (ถ้ามี)"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeSplit(i)}
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label={`เอาแปลงที่ ${i + 1} ออก`}
                >
                  ×
                </button>
                <div className="flex w-full items-center gap-2 pl-1">
                  <span className="shrink-0 text-xs text-slate-500">พื้นที่ที่ตัด</span>
                  <RaiInput label={`แปลงที่ ${i + 1}`} size="sm" className="min-w-0 flex-1" value={r.rai} onChange={(v) => updateSplit(i, { rai: v })} />
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSplit((rows) => [...rows, { sub_plot_id: "", tons: "", rai: "" }])}
                className="font-medium text-emerald-700 hover:underline"
                disabled={split.length >= subPlots.length}
              >
                + เพิ่มแปลง
              </button>
              <span className={`tabular-nums ${splitBad ? "font-medium text-rose-700" : "text-emerald-800"}`}>
                {splitBlank === split.length ? "" : `รวม ${splitSum.toLocaleString("th-TH", { maximumFractionDigits: 3 })} / `}น้ำหนักสุทธิ {(toNumber(weightText) || 0).toLocaleString("th-TH", { maximumFractionDigits: 3 })} ตัน
                {splitBad && splitDiff !== 0 && ` (${splitDiff > 0 ? "ขาด" : "เกิน"} ${Math.abs(splitDiff).toLocaleString("th-TH", { maximumFractionDigits: 3 })})`}
                {splitRai > 0 && ` · ${splitRai.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่ · Yield ${((splitBlank ? toNumber(weightText) || 0 : splitSum) / splitRai).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน/ไร่`}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {splitBlank > 0
                ? `ไม่ได้ใส่ตัน ${splitBlank} แปลง: ระบบแบ่งน้ำหนัก${splitBlank < split.length ? "ที่เหลือ" : "รวม"}ให้ตามไร่ที่ตัด (ถ้าใส่ไร่ไม่ครบ ใช้ขนาดแปลง) และแสดงเป็น “≈ ค่าประมาณ”`
                : "ถ้าแยกน้ำหนักของแต่ละแปลงไม่ได้ เว้นช่องตันว่างได้ ใส่แค่น้ำหนักสุทธิ"}
            </p>
          </fieldset>
        )}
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
        {hasCutChoice && (
          <fieldset className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-medium text-slate-700">
              ผู้ตัดหญ้า (ใช้คิดค่าหญ้า · ภายใน ลูกค้าไม่เห็น)<span className="ml-0.5 text-rose-600">*</span>
            </legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ผู้ตัดหญ้า">
              {[
                { v: "วิสาหกิจ", label: "กลุ่มวิสาหกิจ", rate: plantInfo?.grassRate ?? 0 },
                { v: "SCG", label: "SCG", rate: scgRate ?? 0 },
              ].map((o) => (
                <label
                  key={o.v}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border px-2 py-2 text-sm font-medium transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-amber-600 ${
                    cutBy === o.v ? "border-amber-600 bg-white text-amber-900 ring-2 ring-amber-100" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <input type="radio" name="dl-cut-by" value={o.v} checked={cutBy === o.v} onChange={() => set({ cut_by: o.v })} className="sr-only" />
                  ตัดโดย{o.label}
                  <span className="text-xs font-normal text-slate-500">ค่าหญ้า ฿{o.rate.toLocaleString("th-TH")}/ตัน</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-600">
              {grassRate !== null && (toNumber(weightText) || 0) > 0 && (
                <>
                  ค่าหญ้าที่จะลงอัตโนมัติ {formatBahtExact((toNumber(weightText) || 0) * grassRate)} ·{" "}
                </>
              )}
              ค่าตัดจากน้ำมันรถตัดวันที่ส่ง:{" "}
              {cutDay?.perTon != null ? (
                <strong className="text-amber-900">
                  {formatBahtExact(cutDay.perTon)}/ตัน
                </strong>
              ) : (
                "ยังไม่มีค่าน้ำมันรถตัดของวันนี้"
              )}
              {cutDay?.perTon != null && (
                <span className="text-slate-500">
                  {" "}
                  (น้ำมัน {formatBahtExact(cutDay.fuel)} ÷ ตันที่ส่งทั้งวัน {cutDay.tons.toLocaleString("th-TH", { maximumFractionDigits: 3 })} ตัน)
                </span>
              )}
            </p>
          </fieldset>
        )}
        <Field label="น้ำหนักสุทธิ (ตัน)" htmlFor="dl-weight" required>
          <input id="dl-weight" required inputMode="decimal" pattern="[0-9,]*\.?[0-9]{0,3}" value={weightText} onChange={(e) => setWeightText(e.target.value)} className={`${inputClass} text-right tabular-nums`} placeholder="0.000" />
        </Field>
        <Field label="ราคาต่อตัน (บาท)" htmlFor="dl-price" required>
          <input id="dl-price" required inputMode="decimal" pattern="[0-9,]*\.?[0-9]{0,2}" value={priceText} onChange={(e) => setPriceText(e.target.value)} className={`${inputClass} text-right tabular-nums`} placeholder="0.00" />
        </Field>
        {split.length === 0 && (
          <Field
            label="พื้นที่ที่ตัด ไร่-งาน-ตร.วา (ภายใน · ไม่แสดงในใบส่งสินค้า)"
            htmlFor="dl-rai"
            className="sm:col-span-2"
            hint={
              toNumber(raiText) > 0 && toNumber(weightText) > 0
                ? `Yield ${(toNumber(weightText) / toNumber(raiText)).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน/ไร่ · ดูความคืบหน้าการตัดที่หน้า กิจกรรม`
                : "ระบบลงการตัด (ตัน + ไร่) ในหน้า กิจกรรม ให้อัตโนมัติ ไม่ต้องกรอกซ้ำ"
            }
          >
            <RaiInput id="dl-rai" label="พื้นที่ที่ตัด" className="sm:max-w-sm" value={raiText} onChange={setRaiText} />
          </Field>
        )}
      </div>

      <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3">
        <span className="text-sm text-emerald-900">ยอดเงินรวม</span>
        <span className="text-xl font-semibold tabular-nums text-emerald-800">{formatBahtExact(total)}</span>
      </div>

      <Field label="กำหนดชำระเงินภายในวันที่" htmlFor="dl-due" hint={selected?.payment_terms_days != null ? `เครดิตลูกค้า ${selected.payment_terms_days} วัน` : `ค่าเริ่มต้น ${paymentTermsDays} วันหลังส่งสินค้า`}>
        <input
          id="dl-due"
          type="date"
          value={values.payment_due_date}
          onChange={(e) => {
            setDueTouched(true);
            set({ payment_due_date: e.target.value });
          }}
          className={inputClass}
        />
      </Field>

      <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium text-slate-700">ใบชั่งน้ำหนักและรูปส่งสินค้า</legend>
        <Field label="เลขที่ใบชั่ง" htmlFor="dl-ticket-no" hint="ไม่บังคับ เช่น T-01 · มี 2 ใบใส่ได้ทั้งคู่ เช่น T-01, T-02">
          <input id="dl-ticket-no" value={values.ticket_no} onChange={(e) => set({ ticket_no: e.target.value })} className={inputClass} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <FileAttach
            label="รูปใบชั่งน้ำหนัก ใบที่ 1"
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
          <FileAttach
            label="รูปใบชั่งน้ำหนัก ใบที่ 2 (ถ้ามี)"
            emptyText="ถ่ายรูปใบชั่ง หรือเลือกไฟล์"
            allowPdf
            existingUrl={values.weighbridge_ticket_url_2}
            picked={ticket2}
            onPick={setTicket2}
            onClear={() => {
              setTicket2(null);
              set({ weighbridge_ticket_url_2: null });
            }}
            onBusyChange={busy}
          />
        </div>
        <FileAttach
          label="รูปถ่ายการส่งสินค้า (ไม่บังคับ)"
          emptyText="ถ่ายรูปรถ/สินค้าตอนส่งถึงลูกค้า"
          existingUrl={values.delivery_photo_url}
          picked={photo}
          onPick={setPhoto}
          onClear={() => {
            setPhoto(null);
            set({ delivery_photo_url: null });
          }}
          onBusyChange={busy}
        />
      </fieldset>

      <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium text-slate-700">ใบสั่งซื้อ PO (ถ้ามี)</legend>
        <Field label="เลขที่ PO" htmlFor="dl-po" hint="พิมพ์ในช่อง อ้างอิง ของใบส่งสินค้า">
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

      <details className="group rounded-xl border border-slate-200 p-4" open={hasPayment}>
        <summary className="cursor-pointer text-sm font-medium text-slate-700 marker:text-slate-400">
          หลักฐานการชำระเงิน (ถ้าลูกค้าโอนแล้ว)
        </summary>
        <div className="mt-4 space-y-4">
          <FileAttach
            label="สลิปโอนเงิน"
            emptyText="แนบรูปสลิปโอนเงิน"
            allowPdf
            existingUrl={values.payment_slip_url}
            picked={slip}
            onPick={setSlip}
            onClear={() => {
              setSlip(null);
              set({ payment_slip_url: null });
            }}
            onBusyChange={busy}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="วันที่/เวลาโอน" htmlFor="dl-paid-at">
              <input id="dl-paid-at" type="datetime-local" value={values.payment_paid_at} onChange={(e) => set({ payment_paid_at: e.target.value })} className={inputClass} />
            </Field>
            <Field label="จำนวนเงินที่โอน (บาท)" htmlFor="dl-paid-amount" hint="ว่างไว้ = เท่ากับยอดในใบส่งสินค้า">
              <input
                id="dl-paid-amount"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                className={`${inputClass} text-right tabular-nums`}
                placeholder={total ? total.toFixed(2) : "0.00"}
              />
            </Field>
            <Field label="เลขที่รายการ" htmlFor="dl-paid-ref">
              <input id="dl-paid-ref" value={values.payment_ref} onChange={(e) => set({ payment_ref: e.target.value })} className={inputClass} placeholder="ตามสลิป" />
            </Field>
            <Field label="บันทึกช่วยจำ" htmlFor="dl-paid-memo">
              <input id="dl-paid-memo" value={values.payment_memo} onChange={(e) => set({ payment_memo: e.target.value })} className={inputClass} placeholder="เช่น เนเปียร์ 3.7@1200" />
            </Field>
          </div>
        </div>
      </details>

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
