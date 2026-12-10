"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CircleAlert, CircleCheck, CircleDashed, FileDown, LoaderCircle, Mail, FileText, Pencil, Plus, RotateCcw, Scale, Search, Trash2, Truck } from "lucide-react";
import { deleteDelivery, type DeliveryInput } from "@/app/(app)/deliveries/actions";
import { DeliveryForm } from "@/components/deliveries/delivery-form";
import { PoStatusBadge } from "@/components/deliveries/po-status-badge";
import { PoUpdateForm } from "@/components/deliveries/po-update-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, inputClass } from "@/components/ui/form";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import { PO_STATUSES, PRODUCTS } from "@/lib/constants";
import type { DeliveriesData, DeliveryItem } from "@/lib/deliveries";
import { addDays } from "@/lib/document-settings";
import { formatBahtExact, formatNumber, formatThaiShortDate, isoToBangkokInput } from "@/lib/format";
import type { Role } from "@/lib/types";
import { PlotLink } from "@/components/plots/plot-link";

const PAGE = 100;
const isPdf = (url: string) => url.toLowerCase().split("?")[0].endsWith(".pdf");
const tons = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 3 });

type Dialog =
  | { kind: "form"; initial: DeliveryInput }
  | { kind: "saved"; id: string; dnNumber: string; isNew: boolean }
  | { kind: "po"; delivery: DeliveryItem }
  | { kind: "delete"; delivery: DeliveryItem }
  | null;

export function DeliveriesView({ data, scopeName, role }: { data: DeliveriesData; scopeName: string; role: Role }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [visible, setVisible] = useState(PAGE);
  const [search, setSearch] = useState("");
  // Step 24: links from other pages — ?customer=<id> filters, ?focus=<id> highlights one row
  const [customerFilter, setCustomerFilter] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [subPlot, setSubPlot] = useState("");
  const [product, setProduct] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [notify, setNotify] = useState<{ state: "sending" | "sent" | "warn"; text: string } | null>(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);
  const openedFromLink = useRef(false);
  const isAdminLike = role === "owner" || role === "admin";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.deliveries.filter(
      (d) =>
        (!customerFilter || d.customerId === customerFilter) &&
        (!status || d.poStatus === status) &&
        (!subPlot || d.plots.some((x) => x.subPlotId === subPlot)) &&
        (!product || d.product === product) &&
        (!from || d.deliveryDate >= from) &&
        (!to || d.deliveryDate <= to) &&
        (!q || [d.dnNumber, d.customerName, d.customerCode ?? "", d.truckPlate, d.poNumber ?? "", d.product].some((v) => v.toLowerCase().includes(q))),
    );
  }, [data.deliveries, search, status, subPlot, product, from, to, customerFilter]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get("customer");
    const f = q.get("focus");
    const p = q.get("product");
    if (c) setCustomerFilter(c);
    if (p && (PRODUCTS as readonly string[]).includes(p)) setProduct(p);
    if (f) {
      setFocusId(f);
      const i = data.deliveries.findIndex((d) => d.id === f);
      if (i >= PAGE) setVisible(i + 1);
      setTimeout(() => document.getElementById(`dl-${f}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
    }
  }, [data.deliveries]);

  const totals = useMemo(() => {
    const pending = filtered.filter((d) => d.poStatus === "รอหลักฐาน PO");
    return {
      tons: filtered.reduce((a, d) => a + d.netWeightTons, 0),
      amount: filtered.reduce((a, d) => a + d.totalAmount, 0),
      count: filtered.length,
      pendingCount: pending.length,
      pendingAmount: pending.reduce((a, d) => a + d.totalAmount, 0),
    };
  }, [filtered]);

  // Email links point to /deliveries?po=<id>: open that delivery's PO form directly.
  useEffect(() => {
    if (openedFromLink.current || !isAdminLike) return;
    const poId = new URLSearchParams(window.location.search).get("po");
    const target = poId ? data.deliveries.find((d) => d.id === poId) : undefined;
    if (!target) return;
    openedFromLink.current = true;
    setDialog({ kind: "po", delivery: target });
  }, [data.deliveries, isAdminLike]);

  async function notifyAdmin(id: string) {
    setNotify({ state: "sending", text: "กำลังส่งแจ้งเตือน..." });
    try {
      const res = await fetch("/api/send-po-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const r = (await res.json()) as {
        ok: boolean;
        error?: string;
        alreadySent?: boolean;
        line?: { ok: boolean; error?: string; skipped?: boolean; alreadySent?: boolean };
      };
      const lineSent = r.line?.ok === true;
      const lineWarn = r.line && !r.line.ok && !r.line.skipped ? `ส่ง LINE ไม่สำเร็จ: ${r.line.error ?? ""}` : null;
      if (r.ok) {
        setNotify(
          lineWarn
            ? { state: "warn", text: `ส่งอีเมลแจ้งฝ่ายบัญชีแล้ว แต่${lineWarn}` }
            : { state: "sent", text: lineSent ? "ส่งอีเมลและแจ้งเข้ากลุ่ม LINE แล้ว" : "ส่งอีเมลแจ้งฝ่ายบัญชีแล้ว" },
        );
      } else {
        const emailWarn = r.error ?? "ส่งอีเมลแจ้งไม่สำเร็จ";
        setNotify({
          state: "warn",
          text: lineSent ? `แจ้งเข้ากลุ่ม LINE แล้ว แต่${emailWarn}` : [emailWarn, lineWarn].filter(Boolean).join(" · "),
        });
      }
    } catch {
      setNotify({ state: "warn", text: "ส่งอีเมลแจ้งไม่สำเร็จ (เชื่อมต่อไม่ได้)" });
    }
  }

  const filtersActive = Boolean(search || status || subPlot || product || from || to || customerFilter);

  function openNew() {
    setDialog({
      kind: "form",
      initial: {
        delivery_date: data.today,
        plant_id: data.form.plants.length === 1 ? data.form.plants[0].id : "",
        sub_plot_id: "",
        customer_id: null,
        customer_name: "",
        customer_branch: "",
        customer_address: "",
        cut_rai: null,
        product: PRODUCTS[0],
        cut_by: null,
        plots: [],
        truck_plate: "",
        net_weight_tons: 0,
        price_per_ton: 0,
        weighbridge_ticket_url: null,
        po_number: "",
        po_document_url: null,
        ticket_no: "",
        delivery_photo_url: null,
        payment_due_date: addDays(data.today, data.paymentTermsDays),
        payment_slip_url: null,
        payment_paid_at: "",
        payment_amount: null,
        payment_ref: "",
        payment_memo: "",
      },
    });
  }

  function openEdit(d: DeliveryItem) {
    setDialog({
      kind: "form",
      initial: {
        id: d.id,
        delivery_date: d.deliveryDate,
        plant_id: d.plantId,
        sub_plot_id: d.subPlotId,
        customer_id: d.customerId,
        customer_name: d.customerName,
        customer_branch: d.customerBranch ?? "",
        customer_address: d.customerAddress ?? "",
        cut_rai: d.cutRai,
        product: d.product,
        cut_by: d.cutBy,
        plots: d.plots.length > 1 ? d.plots.map((x) => ({ sub_plot_id: x.subPlotId, tons: x.tons, rai: x.rai })) : [],
        truck_plate: d.truckPlate,
        net_weight_tons: d.netWeightTons,
        price_per_ton: d.pricePerTon,
        weighbridge_ticket_url: d.ticketUrl,
        po_number: d.poNumber ?? "",
        po_document_url: d.poDocumentUrl,
        ticket_no: d.ticketNo ?? "",
        delivery_photo_url: d.deliveryPhotoUrl,
        payment_due_date: d.paymentDueDate ?? "",
        payment_slip_url: d.paymentSlipUrl,
        payment_paid_at: isoToBangkokInput(d.paymentPaidAt),
        payment_amount: d.paymentAmount,
        payment_ref: d.paymentRef ?? "",
        payment_memo: d.paymentMemo ?? "",
      },
    });
  }

  function openFile(url: string, caption: string) {
    if (isPdf(url)) window.open(url, "_blank", "noopener");
    else setLightbox({ url, caption });
  }

  const shown = filtered.slice(0, visible);
  const formInitial = dialog?.kind === "form" ? dialog.initial : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ส่งมอบลูกค้า & ใบสั่งซื้อ PO</h1>
          <p className="mt-1 text-sm text-slate-500">{scopeName}</p>
        </div>
        <Button type="button" onClick={openNew} disabled={data.form.plants.length === 0} className="w-full sm:w-auto">
          <Plus className="size-4" aria-hidden /> บันทึกการส่งมอบ
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Tile icon={Scale} label={filtersActive ? "น้ำหนักรวม (ตามตัวกรอง)" : "น้ำหนักส่งมอบรวม"} value={`${tons.format(totals.tons)} ตัน`} sub={`${formatNumber(totals.count)} เที่ยว`} />
        <Tile icon={CircleCheck} label="มูลค่าส่งมอบรวม" value={formatBahtExact(totals.amount)} sub="น้ำหนัก × ราคาต่อตัน" />
        <Tile icon={CircleDashed} label="รอหลักฐาน PO" value={formatBahtExact(totals.pendingAmount)} sub={`${formatNumber(totals.pendingCount)} รายการ`} tone="amber" />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-2 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative sm:col-span-2">
            <span className="sr-only">ค้นหา</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาเลขที่ DN / ลูกค้า / ทะเบียนรถ / เลขที่ PO" className={`${inputClass} pl-9`} />
          </label>
          <select aria-label="กรองสถานะ PO" value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
            <option value="">ทุกสถานะ PO</option>
            {PO_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select aria-label="กรองแปลงย่อย" value={subPlot} onChange={(e) => setSubPlot(e.target.value)} className={inputClass}>
            <option value="">ทุกแปลงย่อย</option>
            {data.filterSubPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select aria-label="กรองสินค้า" value={product} onChange={(e) => setProduct(e.target.value)} className={inputClass}>
            <option value="">ทุกสินค้า</option>
            {PRODUCTS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <label className="flex min-w-0 items-center gap-2 text-sm text-slate-500">
            <span className="shrink-0">ตั้งแต่</span>
            <input type="date" aria-label="ตั้งแต่วันที่" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} min-w-0`} />
          </label>
          <label className="flex min-w-0 items-center gap-2 text-sm text-slate-500">
            <span className="shrink-0">ถึง</span>
            <input type="date" aria-label="ถึงวันที่" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} min-w-0`} />
          </label>
          {customerFilter && (
            <p className="text-sm text-emerald-800 sm:col-span-2 lg:col-span-4">
              แสดงเฉพาะลูกค้า: <strong>{data.customerList.find((c) => c.id === customerFilter)?.name ?? data.deliveries.find((d) => d.customerId === customerFilter)?.customerName ?? "-"}</strong>
            </p>
          )}
          {filtersActive && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatus("");
                setSubPlot("");
                setProduct("");
                setFrom("");
                setTo("");
                setCustomerFilter("");
              }}
              className="inline-flex items-center gap-1 justify-self-start text-sm font-medium text-emerald-700 hover:underline sm:col-span-2 lg:col-span-4"
            >
              <RotateCcw className="size-3.5" aria-hidden /> ล้างตัวกรอง
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">
            {data.deliveries.length === 0 ? "ยังไม่มีการบันทึกการส่งมอบ" : "ไม่มีรายการที่ตรงกับตัวกรอง"}
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1000px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left font-medium">เลขที่ / วันที่</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">ลูกค้า / ทะเบียนรถ</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">แปลง</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">น้ำหนัก × ราคา</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">ยอดเงิน</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">PO</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((d) => (
                    <tr key={d.id} id={`dl-${d.id}`} className={clsx("align-top hover:bg-slate-50/60", focusId === d.id && "bg-amber-50 ring-2 ring-amber-300 ring-inset")}>
                      <td className="px-4 py-3">
                        <a href={`/dn/${d.id}`} target="_blank" rel="noreferrer" className="font-medium whitespace-nowrap text-slate-900 underline decoration-slate-300 decoration-dashed underline-offset-4 hover:text-emerald-700">
                          {d.dnNumber}
                        </a>
                        <p className="text-xs text-slate-500">{formatThaiShortDate(d.deliveryDate)}</p>
                      </td>
                      <td className="px-3 py-3">
                        <CustomerName d={d} />
                        <ProductChip product={d.product} />
                        <CutByChip cutBy={d.cutBy} />
                        {d.truckPlate && (
                          <p className="inline-flex items-center gap-1 text-xs text-slate-500">
                            <Truck className="size-3.5" aria-hidden /> {d.truckPlate}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <p className="text-slate-800"><DeliveryPlots d={d} /></p>
                        <p className="text-xs text-slate-500">{d.plantName}</p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap text-slate-700">
                        {tons.format(d.netWeightTons)} ตัน
                        <p className="text-xs text-slate-400">× {formatBahtExact(d.pricePerTon)}</p>
                        <RaiYield d={d} />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">{formatBahtExact(d.totalAmount)}</td>
                      <td className="px-3 py-3">
                        <PoCell d={d} onOpen={openFile} />
                      </td>
                      <td className="px-4 py-2">
                        <Actions
                          d={d}
                          isAdminLike={isAdminLike}
                          isOwner={role === "owner"}
                          onTicket={() => d.ticketUrl && openFile(d.ticketUrl, `ใบชั่ง ${d.dnNumber}`)}
                          onPo={() => setDialog({ kind: "po", delivery: d })}
                          onEdit={() => openEdit(d)}
                          onDelete={() => setDialog({ kind: "delete", delivery: d })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white">
                    <th scope="row" colSpan={3} className="px-4 py-3 text-left font-semibold">
                      รวม {formatNumber(totals.count)} รายการ
                    </th>
                    <td className="px-3 py-3 text-right tabular-nums">{tons.format(totals.tons)} ตัน</td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatBahtExact(totals.amount)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>

            <ul className="divide-y divide-slate-100 md:hidden">
              {shown.map((d) => (
                <li key={d.id} id={`dl-${d.id}`} className={clsx("space-y-2 p-4", focusId === d.id && "bg-amber-50 ring-2 ring-amber-300 ring-inset")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CustomerName d={d} />
                      <p className="text-xs text-slate-500">
                        <a href={`/dn/${d.id}`} target="_blank" rel="noreferrer" className="underline decoration-dashed underline-offset-4">
                          {d.dnNumber}
                        </a>{" "}
                        · {formatThaiShortDate(d.deliveryDate)}
                      </p>
                    </div>
                    <p className="font-semibold tabular-nums whitespace-nowrap text-slate-900">{formatBahtExact(d.totalAmount)}</p>
                  </div>
                  <p className="text-xs text-slate-500">
                    <ProductChip product={d.product} /> <CutByChip cutBy={d.cutBy} /> {tons.format(d.netWeightTons)} ตัน × {formatBahtExact(d.pricePerTon)} · <DeliveryPlots d={d} /> ({d.plantCode})
                    {d.truckPlate ? ` · ${d.truckPlate}` : ""}
                  </p>
                  <RaiYield d={d} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <PoCell d={d} onOpen={openFile} />
                    <Actions
                      d={d}
                      isAdminLike={isAdminLike}
                      isOwner={role === "owner"}
                      onTicket={() => d.ticketUrl && openFile(d.ticketUrl, `ใบชั่ง ${d.dnNumber}`)}
                      onPo={() => setDialog({ kind: "po", delivery: d })}
                      onEdit={() => openEdit(d)}
                      onDelete={() => setDialog({ kind: "delete", delivery: d })}
                    />
                  </div>
                </li>
              ))}
            </ul>

            {filtered.length > visible && (
              <div className="border-t border-slate-100 p-4 text-center">
                <Button type="button" variant="secondary" onClick={() => setVisible((v) => v + PAGE)}>
                  แสดงเพิ่ม ({formatNumber(filtered.length - visible)} รายการ)
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      {data.truncated && <p className="text-center text-xs text-slate-400">แสดง 2,000 รายการล่าสุด เลือก Plant ที่หัวเว็บเพื่อดูเฉพาะ Plant นั้น</p>}

      <Modal
        open={dialog?.kind === "form"}
        onClose={() => setDialog(null)}
        title={formInitial?.id ? "แก้ไขการส่งมอบ" : "บันทึกการส่งมอบ"}
        description="ระบบออกเลขที่ใบส่งของ (DN) ให้อัตโนมัติ"
        size="lg"
      >
        {formInitial && (
          <DeliveryForm
            key={formInitial.id ?? "new"}
            initial={formInitial}
            form={
              formInitial.id && !data.form.plants.some((p) => p.id === formInitial.plant_id)
                ? {
                    plants: [{ id: formInitial.plant_id, name: data.deliveries.find((x) => x.id === formInitial.id)?.plantName ?? "" }],
                    subPlots: data.filterSubPlots.map((s) => ({ id: s.id, plantId: formInitial.plant_id, name: s.label })),
                  }
                : data.form
            }
            customers={data.customers}
            customerList={data.customerList}
            paymentTermsDays={data.paymentTermsDays}
            cutCosts={data.cutCosts}
            onCancel={() => setDialog(null)}
            onSaved={(id, dnNumber) => {
              setDialog({ kind: "saved", id, dnNumber, isNew: !formInitial.id });
              setNotify(null);
              if (!formInitial.id) void notifyAdmin(id);
              router.refresh();
            }}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === "saved"} onClose={() => setDialog(null)} title="บันทึกการส่งมอบเรียบร้อย" size="sm">
        {dialog?.kind === "saved" && (
          <div className="space-y-5 text-center">
            <CircleCheck className="mx-auto size-12 text-emerald-600" aria-hidden />
            <div>
              <p className="text-sm text-slate-500">เลขที่ใบส่งของ</p>
              <p className="text-2xl font-semibold tracking-tight text-slate-900">{dialog.dnNumber}</p>
            </div>
            {notify && (
              <p
                role={notify.state === "warn" ? "alert" : "status"}
                className={clsx(
                  "flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm",
                  notify.state === "sent" && "border-emerald-200 bg-emerald-50 text-emerald-800",
                  notify.state === "sending" && "border-slate-200 bg-slate-50 text-slate-600",
                  notify.state === "warn" && "border-amber-200 bg-amber-50 text-amber-900",
                )}
              >
                {notify.state === "sending" ? (
                  <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
                ) : notify.state === "sent" ? (
                  <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
                ) : (
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                )}
                <span className="min-w-0 break-words">
                  {notify.text}
                  {notify.state === "warn" && <span className="block text-xs">รายการส่งมอบบันทึกเรียบร้อยแล้ว ไม่ต้องบันทึกซ้ำ</span>}
                </span>
              </p>
            )}
            <a
              href={`/dn/${dialog.id}?print=1`}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 font-medium text-white shadow-sm hover:bg-emerald-800"
            >
              <FileDown className="size-5" aria-hidden /> ดาวน์โหลดใบส่งของ (PDF)
            </a>
            <div className="flex flex-col gap-2 sm:flex-row">
              {dialog.isNew && (
                <Button type="button" variant="secondary" className="flex-1" onClick={openNew}>
                  <Plus className="size-4" aria-hidden /> บันทึกเที่ยวถัดไป
                </Button>
              )}
              <Button type="button" variant="ghost" className="flex-1" onClick={() => setDialog(null)}>
                ปิด
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={dialog?.kind === "po"} onClose={() => setDialog(null)} title="อัปเดตใบสั่งซื้อ PO">
        {dialog?.kind === "po" && (
          <PoUpdateForm
            delivery={dialog.delivery}
            onCancel={() => setDialog(null)}
            onDone={() => {
              setDialog(null);
              router.refresh();
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onClose={() => setDialog(null)}
        title="ลบรายการส่งมอบ"
        message={
          dialog?.kind === "delete" && (
            <>
              ต้องการลบ <strong>{dialog.delivery.dnNumber}</strong> ({dialog.delivery.customerName} · {formatBahtExact(dialog.delivery.totalAmount)}) ใช่หรือไม่?
              เลขที่ DN นี้จะไม่ถูกนำกลับมาใช้ใหม่
            </>
          )
        }
        onConfirm={() => deleteDelivery(dialog?.kind === "delete" ? dialog.delivery.id : "")}
        onDone={() => router.refresh()}
      />

      <Lightbox image={lightbox} onClose={closeLightbox} />
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  sub,
  tone = "emerald",
}: {
  icon: typeof Scale;
  label: string;
  value: string;
  sub: string;
  tone?: "emerald" | "amber";
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className={clsx("grid size-10 shrink-0 place-items-center rounded-xl", tone === "emerald" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-lg font-semibold tabular-nums text-slate-900">{value}</p>
        <p className="text-xs text-slate-400">{sub}</p>
      </div>
    </div>
  );
}

const PRODUCT_TONE: Record<string, string> = {
  หญ้าสดสับ: "bg-lime-50 text-lime-800 ring-lime-200",
  หญ้าแห้ง: "bg-amber-50 text-amber-800 ring-amber-200",
  หญ้าหมัก: "bg-teal-50 text-teal-800 ring-teal-200",
};

function CutByChip({ cutBy }: { cutBy: string | null }) {
  if (!cutBy) return null;
  return (
    <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
      ตัดโดย{cutBy === "SCG" ? " SCG" : "วิสาหกิจ"}
    </span>
  );
}

function ProductChip({ product }: { product: string }) {
  return (
    <span className={clsx("mr-1 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", PRODUCT_TONE[product] ?? "bg-slate-50 text-slate-700 ring-slate-200")}>
      {product}
    </span>
  );
}

function PoCell({ d, onOpen }: { d: DeliveryItem; onOpen: (url: string, caption: string) => void }) {
  const paid = Boolean(d.paymentSlipUrl || d.paymentPaidAt);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        <PoStatusBadge status={d.poStatus} />
        {paid && (
          <button
            type="button"
            disabled={!d.paymentSlipUrl}
            onClick={() => d.paymentSlipUrl && onOpen(d.paymentSlipUrl, `สลิปโอนเงิน ${d.dnNumber}`)}
            className="inline-flex items-center rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white enabled:hover:bg-emerald-700"
            aria-label={`ชำระเงินแล้ว ${d.dnNumber}${d.paymentSlipUrl ? " ดูสลิป" : ""}`}
          >
            ชำระแล้ว
          </button>
        )}
      </div>
      {(d.poNumber || d.poDocumentUrl) && (
        <p className="flex items-center gap-1.5 text-xs text-slate-600">
          {d.poNumber ?? "ไม่มีเลขที่"}
          {d.poDocumentUrl && (
            <button
              type="button"
              onClick={() => onOpen(d.poDocumentUrl as string, `PO ${d.poNumber ?? ""} · ${d.dnNumber}`)}
              className="inline-flex items-center gap-0.5 font-medium text-emerald-700 hover:underline"
              aria-label={`ดูหลักฐาน PO ${d.dnNumber}`}
            >
              <FileText className="size-3.5" aria-hidden /> ดูหลักฐาน
            </button>
          )}
        </p>
      )}
    </div>
  );
}

function Actions({
  d,
  isAdminLike,
  isOwner,
  onTicket,
  onPo,
  onEdit,
  onDelete,
}: {
  d: DeliveryItem;
  isAdminLike: boolean;
  isOwner: boolean;
  onTicket: () => void;
  onPo: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const iconBtn = "grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800";
  return (
    <div className="flex items-center justify-end gap-1">
      <a href={`/dn/${d.id}?print=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" aria-label={`ดาวน์โหลดใบส่งของ ${d.dnNumber}`}>
        <FileDown className="size-3.5" aria-hidden /> PDF
      </a>
      {isAdminLike && (
        <button type="button" onClick={onPo} className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800" aria-label={`อัปเดต PO ${d.dnNumber}`}>
          PO
        </button>
      )}
      {d.ticketUrl && (
        <button type="button" onClick={onTicket} className={iconBtn} aria-label={`ดูใบชั่ง ${d.dnNumber}`}>
          <Scale className="size-4" />
        </button>
      )}
      {isAdminLike && (
        <button type="button" onClick={onEdit} className={iconBtn} aria-label={`แก้ไข ${d.dnNumber}`}>
          <Pencil className="size-4" />
        </button>
      )}
      {isOwner && (
        <button type="button" onClick={onDelete} className="grid size-8 place-items-center rounded-lg text-rose-600 hover:bg-rose-50" aria-label={`ลบ ${d.dnNumber}`}>
          <Trash2 className="size-4" />
        </button>
      )}
    </div>
  );
}

/** Customer name linking to the customer list (step 24) */
function CustomerName({ d }: { d: DeliveryItem }) {
  return (
    <p className="text-slate-900">
      {d.customerId ? (
        <Link href={`/customers?focus=${d.customerId}`} className="font-medium underline decoration-slate-300 decoration-dashed underline-offset-4 hover:text-emerald-700">
          {d.customerName}
        </Link>
      ) : (
        d.customerName
      )}
      {d.customerBranch && <span className="text-xs text-slate-500"> · {d.customerBranch}</span>}
    </p>
  );
}

/** ไร่ที่ตัด + Yield ตัน/ไร่ (ภายใน · step 24) */
function RaiYield({ d }: { d: DeliveryItem }) {
  if (d.cutRai == null || d.cutRai <= 0) return null;
  return (
    <p className="text-xs text-emerald-700 tabular-nums">
      {d.cutRai.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่ · {(d.netWeightTons / d.cutRai).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน/ไร่
    </p>
  );
}

/** Plot name(s) of a sale, each linking to its plot page (tons shown when the sale is split). */
function DeliveryPlots({ d }: { d: DeliveryItem }) {
  const tonFmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 3 });
  return (
    <>
      {d.plots.map((p, i) => (
        <span key={p.subPlotId}>
          {i > 0 && ", "}
          <PlotLink id={p.subPlotId} name={p.name} />
          {d.plots.length > 1 && ` (${tonFmt.format(p.tons)} ตัน)`}
        </span>
      ))}
    </>
  );
}
