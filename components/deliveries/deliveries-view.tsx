"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Banknote, ChartNoAxesCombined, CircleAlert, CircleCheck, Coins, FileClock, FileDown, FileSpreadsheet, Inbox, ListChecks, LoaderCircle, Mail, Plus, Printer, Scale, Truck, WalletCards } from "lucide-react";
import { deleteDelivery, type DeliveryInput } from "@/app/(app)/deliveries/actions";
import { AlertCenter, isIncomplete } from "@/components/deliveries/alert-center";
import { DeliveryAnalyticsLazy } from "@/components/deliveries/delivery-analytics-lazy";
import { DeliveryForm } from "@/components/deliveries/delivery-form";
import { DeliveryDataTable, type DeliveryRow } from "@/components/deliveries/delivery-table";
import { EMPTY_FILTERS, FilterPanel, type DeliveryFilters } from "@/components/deliveries/filter-panel";
import { KpiCard } from "@/components/deliveries/kpi-card";
import { PageHeader } from "@/components/deliveries/page-header";
import { PoUpdateForm } from "@/components/deliveries/po-update-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteRequestPanel, RequestDeleteDialog } from "@/components/deliveries/delete-requests";
import type { DeleteRequestData } from "@/lib/delivery-requests";
import { canRecordMoney, canUpdatePo, isPM } from "@/lib/roles";
import { Button } from "@/components/ui/form";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import { PRODUCTS } from "@/lib/constants";
import type { DeliveriesData, DeliveryItem } from "@/lib/deliveries";
import { paidAmountOf, paymentStatusOf, presetRange, type DatePreset } from "@/lib/delivery-status";
import { addDays } from "@/lib/document-settings";
import { deliveriesCsv, downloadCsv } from "@/lib/delivery-export";
import { formatBahtExact, formatNumber, isoToBangkokInput } from "@/lib/format";
import type { Role } from "@/lib/types";

const isPdf = (url: string) => url.toLowerCase().split("?")[0].endsWith(".pdf");
const tonFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Dialog =
  | { kind: "form"; initial: DeliveryInput }
  | { kind: "saved"; id: string; dnNumber: string; isNew: boolean }
  | { kind: "po"; delivery: DeliveryItem }
  | { kind: "delete"; delivery: DeliveryItem }
  | null;

/** หน้า ส่งมอบลูกค้า & ใบสั่งซื้อ PO (ออกแบบใหม่ step 28 — ฟังก์ชันเดิมทั้งหมดคงไว้) */
export function DeliveriesView({
  data,
  scopeName,
  role,
  userId,
  requests,
}: {
  data: DeliveriesData;
  scopeName: string;
  role: Role;
  userId: string;
  requests: DeleteRequestData;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [filters, setFilters] = useState<DeliveryFilters>(EMPTY_FILTERS);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [notify, setNotify] = useState<{ state: "sending" | "sent" | "warn"; text: string } | null>(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);
  const openedFromLink = useRef(false);
  // step 43: PO = PM/staff/ฝ่ายบัญชี · แก้/ลบ = PM · staff ขอลบได้
  const canPo = canUpdatePo(role);
  const canAdd = canRecordMoney(role);
  const [requestFor, setRequestFor] = useState<DeliveryItem | null>(null);
  const pendingDeleteIds = useMemo(() => new Set(requests.pending.map((r) => r.deliveryId).filter((x): x is string => Boolean(x))), [requests.pending]);
  const patch = useCallback((p: Partial<DeliveryFilters>) => setFilters((f) => ({ ...f, ...p })), []);
  // step 28 (Phase 2): แท็บ — ผู้บริหาร/บัญชีเริ่มที่ภาพรวม, พนักงานเริ่มที่รายการ
  const [tab, setTab] = useState<"overview" | "list" | "profit">(role === "owner" || role === "executive" ? "overview" : "list");
  const tableTop = useRef<HTMLDivElement>(null);

  /** กดกราฟ / การแจ้งเตือน → เปิดแท็บรายการพร้อมตัวกรอง */
  const drill = useCallback(
    (p: Partial<DeliveryFilters>) => {
      patch(p);
      setTab("list");
      setTimeout(() => tableTop.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    },
    [patch],
  );

  // สถานะชำระเงิน (คำนวณจากข้อมูลการโอนที่มีอยู่) ติดไปกับทุกแถว
  const rows: DeliveryRow[] = useMemo(
    () => data.deliveries.map((d) => ({ ...d, pay: paymentStatusOf(d, data.today), paid: paidAmountOf(d) })),
    [data.deliveries, data.today],
  );

  const customerKey = (d: DeliveryItem) => d.customerId ?? `name:${d.customerName}`;

  const filterOptions = useMemo(() => {
    const plants = new Map<string, string>();
    const customers = new Map<string, string>();
    for (const d of data.deliveries) {
      plants.set(d.plantId, d.plantName);
      if (!customers.has(customerKey(d))) customers.set(customerKey(d), d.customerName);
    }
    for (const c of data.customerList) if (!customers.has(c.id)) customers.set(c.id, c.name);
    return {
      plants: [...plants].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "th")),
      customers: [...customers].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, "th")),
    };
  }, [data.deliveries, data.customerList]);

  const subPlotOptions = useMemo(() => {
    if (!filters.plant) return data.filterSubPlots;
    const ids = new Set(data.deliveries.filter((d) => d.plantId === filters.plant).flatMap((d) => d.plots.map((p) => p.subPlotId)));
    return data.filterSubPlots.filter((s) => ids.has(s.id));
  }, [data.filterSubPlots, data.deliveries, filters.plant]);

  // ตัวกรองทุกอย่าง ยกเว้นสถานะ PO / ชำระเงิน (ใช้ทำตัวเลขสรุปที่ไม่หายเมื่อกดการ์ด)
  const baseFiltered = useMemo(() => {
    const f = filters;
    const q = f.search.trim().toLowerCase();
    return rows.filter(
      (d) =>
        (!f.customer || customerKey(d) === f.customer) &&
        (!f.plant || d.plantId === f.plant) &&
        (!f.subPlot || d.plots.some((x) => x.subPlotId === f.subPlot)) &&
        (!f.product || d.product === f.product) &&
        (!f.from || d.deliveryDate >= f.from) &&
        (!f.to || d.deliveryDate <= f.to) &&
        (!q || [d.dnNumber, d.customerName, d.customerCode ?? "", d.truckPlate, d.poNumber ?? "", d.product].some((v) => v.toLowerCase().includes(q))),
    );
  }, [rows, filters]);

  const filtered = useMemo(
    () =>
      baseFiltered.filter(
        (d) =>
          (!filters.po || (filters.po === "__no_po_number" ? !d.poNumber : d.poStatus === filters.po)) &&
          (!filters.payment || (filters.payment === "__unpaid" ? d.pay !== "ชำระแล้ว" : d.pay === filters.payment)) &&
          (!filters.flag || (filters.flag === "no_ticket" ? !d.ticketUrl : filters.flag === "incomplete" ? isIncomplete(d) : true)),
      ),
    [baseFiltered, filters.po, filters.payment, filters.flag],
  );

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get("customer");
    const f = q.get("focus");
    const p = q.get("product");
    const next: Partial<DeliveryFilters> = {};
    if (c) next.customer = c;
    if (p && (PRODUCTS as readonly string[]).includes(p)) next.product = p;
    if (c || next.product) patch(next);
    if (f) setFocusId(f);
    if (c || f || p || q.get("po") || q.get("tab") === "list") setTab("list");
  }, [patch]);

  const totals = useMemo(() => {
    const sum = (list: DeliveryRow[], pick: (d: DeliveryRow) => number) => list.reduce((a, d) => a + pick(d), 0);
    const pendingPo = filtered.filter((d) => d.poStatus === "รอหลักฐาน PO");
    const paidRows = filtered.filter((d) => d.paid > 0);
    const unpaid = filtered.filter((d) => d.pay !== "ชำระแล้ว");
    const tons = sum(filtered, (d) => d.netWeightTons);
    const amount = sum(filtered, (d) => d.totalAmount);
    return {
      tons,
      amount,
      count: filtered.length,
      avgPrice: tons > 0 ? amount / tons : null,
      pendingCount: pendingPo.length,
      pendingAmount: sum(pendingPo, (d) => d.totalAmount),
      paidCount: filtered.filter((d) => d.pay === "ชำระแล้ว").length,
      paidAmount: sum(paidRows, (d) => d.paid),
      outstandingCount: unpaid.length,
      outstandingAmount: sum(unpaid, (d) => d.totalAmount - d.paid),
      overdueCount: unpaid.filter((d) => d.pay === "เกินกำหนดชำระ").length,
    };
  }, [filtered]);

  const filtersActive = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  function setPreset(preset: DatePreset) {
    const r = presetRange(preset, data.today);
    if (preset === "custom") patch({ preset });
    else patch({ preset, from: r?.from ?? "", to: r?.to ?? "" });
  }

  /** กดการ์ดสรุป = กรองตาราง (กดซ้ำ = ยกเลิก) */
  function toggleCard(p: Partial<DeliveryFilters>) {
    const same = Object.entries(p).every(([k, v]) => filters[k as keyof DeliveryFilters] === v);
    patch(same ? { po: "", payment: "" } : { po: "", payment: "", ...p });
  }


  // Email links point to /deliveries?po=<id>: open that delivery's PO form directly.
  useEffect(() => {
    if (openedFromLink.current || !canPo) return;
    const poId = new URLSearchParams(window.location.search).get("po");
    const target = poId ? data.deliveries.find((d) => d.id === poId) : undefined;
    if (!target) return;
    openedFromLink.current = true;
    setDialog({ kind: "po", delivery: target });
  }, [data.deliveries, canPo]);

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
        weighbridge_ticket_url_2: null,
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
        plots: d.plots.length > 1 ? d.plots.map((x) => ({ sub_plot_id: x.subPlotId, tons: x.tonsEstimated ? null : x.tons, rai: x.rai })) : [],
        truck_plate: d.truckPlate,
        net_weight_tons: d.netWeightTons,
        price_per_ton: d.pricePerTon,
        weighbridge_ticket_url: d.ticketUrl,
        weighbridge_ticket_url_2: d.ticketUrl2,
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

  const formInitial = dialog?.kind === "form" ? dialog.initial : null;
  return (
    <div className="space-y-5">
      <PageHeader
        icon={Truck}
        title="ส่งมอบลูกค้า & ใบสั่งซื้อ PO"
        subtitle={scopeName}
        actions={
          canAdd && (
          <button
            type="button"
            onClick={openNew}
            disabled={data.form.plants.length === 0}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 text-[15px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(6,78,59,0.6)] transition hover:bg-[#007F5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] disabled:opacity-60 sm:w-auto"
          >
            <Plus className="size-5" aria-hidden /> บันทึกการส่งมอบ
          </button>
          )
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <KpiCard
          icon={Scale}
          title={filtersActive ? "น้ำหนักส่งมอบ (ตามตัวกรอง)" : "น้ำหนักส่งมอบรวม"}
          value={tonFmt.format(totals.tons)}
          unit="ตัน"
          sub={`${formatNumber(totals.count)} เที่ยว`}
          tone="green"
          className="lg:col-span-2"
        />
        <KpiCard
          icon={Banknote}
          title="มูลค่าส่งมอบรวม"
          value={formatBahtExact(totals.amount)}
          sub={totals.avgPrice === null ? "ยังไม่มีรายการ" : `ราคาเฉลี่ย ${formatBahtExact(totals.avgPrice)}/ตัน`}
          tone="dark"
          className="lg:col-span-2"
        />
        <KpiCard
          icon={FileClock}
          title="รอหลักฐาน PO"
          value={formatBahtExact(totals.pendingAmount)}
          sub={`${formatNumber(totals.pendingCount)} รายการ`}
          tone="amber"
          active={filters.po === "รอหลักฐาน PO"}
          onClick={() => toggleCard({ po: "รอหลักฐาน PO" })}
          className="sm:col-span-2"
        />
        <KpiCard
          icon={CircleCheck}
          title="ชำระเงินแล้ว"
          value={formatBahtExact(totals.paidAmount)}
          sub={`${formatNumber(totals.paidCount)} รายการชำระครบ`}
          tone="green"
          active={filters.payment === "ชำระแล้ว"}
          onClick={() => toggleCard({ payment: "ชำระแล้ว" })}
          className="lg:col-span-3"
          compact
        />
        <KpiCard
          icon={WalletCards}
          title="ยอดค้างชำระ"
          value={formatBahtExact(totals.outstandingAmount)}
          sub={
            <>
              {formatNumber(totals.outstandingCount)} รายการ
              {totals.overdueCount > 0 && <span className="font-semibold text-[#DC2626]"> · เกินกำหนด {formatNumber(totals.overdueCount)}</span>}
            </>
          }
          tone={totals.overdueCount > 0 ? "red" : "amber"}
          active={filters.payment === "__unpaid"}
          onClick={() => toggleCard({ payment: "__unpaid" })}
          className="lg:col-span-3"
          compact
        />
      </div>

      <DeleteRequestPanel data={requests} role={role} userId={userId} />

      {/* แท็บ */}
      <div role="tablist" aria-label="มุมมอง" className="flex gap-1 overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] [scrollbar-width:none] print:hidden">
        {(
          [
            ["overview", "ภาพรวมผู้บริหาร", ChartNoAxesCombined],
            ["list", `รายการส่งมอบ (${formatNumber(filtered.length)})`, ListChecks],
            ["profit", "ต้นทุน & กำไร", Coins],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={clsx(
              "inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition",
              tab === key ? "bg-[#007F5F] text-white shadow-sm" : "text-[#64748B] hover:bg-[#F4F7F6] hover:text-[#064E3B]",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      <div className="print:hidden">
        <FilterPanel
          value={filters}
          onChange={patch}
          onPreset={setPreset}
          onClear={() => setFilters(EMPTY_FILTERS)}
          active={filtersActive}
          resultCount={filtered.length}
          totalCount={rows.length}
          plants={filterOptions.plants}
          subPlots={subPlotOptions}
          customers={filterOptions.customers}
        />
      </div>

      {tab === "overview" && (
        <div className="space-y-4">
          <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
          <AlertCenter rows={filtered} allRows={rows} targets={data.salesTargets} today={data.today} filters={filters} onOpen={drill} onShowTarget={() => document.getElementById("target-card")?.scrollIntoView({ behavior: "smooth" })} />
          <div id="target-card">
            <DeliveryAnalyticsLazy rows={filtered} allRows={rows} targets={data.salesTargets} today={data.today} filters={filters} plants={filterOptions.plants} onDrill={drill} />
          </div>
          <div className="flex justify-end print:hidden">
            <Button type="button" variant="secondary" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden /> พิมพ์ / บันทึก PDF สรุปผู้บริหาร
            </Button>
          </div>
        </div>
      )}

      {tab === "profit" && (
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-12 text-center">
          <Coins className="mx-auto size-10 text-[#007F5F]" aria-hidden />
          <p className="mt-3 text-base font-semibold text-[#0F172A]">ต้นทุน & กำไร อยู่ระหว่างพัฒนา (Phase 3)</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-[#64748B]">
            จะเชื่อมค่าใช้จ่ายรายแปลง รอบตัด และยอดส่งมอบ เพื่อคำนวณต้นทุนต่อตัน กำไรขั้นต้น และกำไรต่อไร่ ระหว่างนี้ดูต้นทุนได้ที่หน้า “ภาพรวม”
          </p>
        </div>
      )}

      {tab === "list" && (
        <div ref={tableTop} className="scroll-mt-24 space-y-3">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={filtered.length === 0}
              onClick={() => downloadCsv(`deliveries-${data.today}.csv`, deliveriesCsv(filtered))}
            >
              <FileSpreadsheet className="size-4" aria-hidden /> Export Excel (CSV) · {formatNumber(filtered.length)} รายการ
            </Button>
          </div>
        {filtered.length === 0 ? (
          <EmptyState
            title={data.deliveries.length === 0 ? "ยังไม่มีการบันทึกการส่งมอบ" : "ไม่มีรายการที่ตรงกับตัวกรอง"}
            hint={data.deliveries.length === 0 ? "กด “บันทึกการส่งมอบ” เพื่อเริ่มบันทึกเที่ยวแรก" : "ลองเปลี่ยนช่วงเวลาหรือกด “ล้างตัวกรอง”"}
            action={
              filtersActive ? (
                <Button type="button" variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                  ล้างตัวกรอง
                </Button>
              ) : null
            }
          />
        ) : (
          <DeliveryDataTable
            rows={filtered}
            totals={totals}
            focusId={focusId}
            resetKey={JSON.stringify(filters)}
            handlers={{
              canPo,
              canEdit: isPM(role),
              isOwner: isPM(role),
              canRequestDelete: role === "staff" && requests.ready,
              pendingDeleteIds,
              onFile: openFile,
              onPo: (d) => setDialog({ kind: "po", delivery: d }),
              onEdit: openEdit,
              onDelete: (d) => setDialog({ kind: "delete", delivery: d }),
              onRequestDelete: (d) => setRequestFor(d),
            }}
          />
        )}
        </div>
      )}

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

      <RequestDeleteDialog delivery={requestFor} onClose={() => setRequestFor(null)} />

      <Lightbox image={lightbox} onClose={closeLightbox} />
    </div>
  );
}

function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-[#E8F5EE] text-[#007F5F]">
        <Inbox className="size-7" aria-hidden />
      </span>
      <p className="text-base font-semibold text-[#0F172A]">{title}</p>
      {hint && <p className="text-sm text-[#64748B]">{hint}</p>}
      {action}
    </div>
  );
}
