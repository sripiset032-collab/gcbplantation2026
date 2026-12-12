"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  BadgeCheck,
  CircleDashed,
  FileText,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import { deleteExpense, setExpenseVerified, type ExpenseInput } from "@/app/(app)/expenses/actions";
import { ExpenseForm, OVERHEAD } from "@/components/expenses/expense-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, inputClass } from "@/components/ui/form";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import type { CutCostMap } from "@/lib/cut-cost";
import type { ExpenseItem, ExpensesData } from "@/lib/expenses";
import { formatBaht, formatBahtExact, formatNumber, formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";
import { PlotLink } from "@/components/plots/plot-link";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 100;

const isPdf = (url: string) => url.toLowerCase().split("?")[0].endsWith(".pdf");

export function ExpensesView({
  data,
  scopeName,
  role,
  userId,
  extraAction,
}: {
  data: ExpensesData;
  scopeName: string;
  role: Role;
  userId: string;
  /** step 30b: ปุ่มเบิกน้ำมันจากแกลลอน */
  extraAction?: React.ReactNode;
}) {
  const router = useRouter();
  const nowMs = useMemo(() => Date.parse(data.now), [data.now]);
  const [formInitial, setFormInitial] = useState<ExpenseInput | null>(null);
  const [toDelete, setToDelete] = useState<ExpenseItem | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [visible, setVisible] = useState(PAGE);
  // Step 24: /expenses?focus=<id> (from the plot page) highlights one row
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category");
    if (cat) setCategory(cat);
    const f = params.get("focus");
    if (!f) return;
    setFocusId(f);
    const i = data.expenses.findIndex((x) => x.id === f);
    if (i >= PAGE) setVisible(i + 1);
    setTimeout(() => document.getElementById(`exp-${f}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
  }, [data.expenses]);

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [subPlot, setSubPlot] = useState("");
  const [category, setCategory] = useState("");
  const [verification, setVerification] = useState("");
  const [search, setSearch] = useState("");

  const closeLightbox = useCallback(() => setLightbox(null), []);
  const isAdminLike = role === "owner" || role === "admin";

  /** Hours left before a staff member's own row locks (null = locked / not theirs) */
  function staffHoursLeft(e: ExpenseItem): number | null {
    if (e.createdBy !== userId || e.locked || e.verified) return null;
    const left = Date.parse(e.createdAt) + DAY_MS - nowMs;
    return left > 0 ? Math.ceil(left / 3_600_000) : null;
  }
  const canEdit = (e: ExpenseItem) => !e.deliveryId && (isAdminLike || staffHoursLeft(e) !== null);
  const canDelete = (e: ExpenseItem) => !e.deliveryId && (role === "owner" || (role === "staff" && staffHoursLeft(e) !== null));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.expenses.filter(
      (e) =>
        (!from || e.expenseDate >= from) &&
        (!to || e.expenseDate <= to) &&
        (!subPlot ||
          (subPlot === OVERHEAD ? e.subPlotId === null : e.subPlotId === subPlot || Boolean(e.plotSplit?.plots.some((p) => p.subPlotId === subPlot)))) &&
        (!category || e.category === category) &&
        (!verification || (verification === "verified" ? e.verified : !e.verified)) &&
        (!q ||
          e.description.toLowerCase().includes(q) ||
          (e.creatorName ?? "").toLowerCase().includes(q) ||
          (e.subPlotName ?? "ส่วนกลาง").toLowerCase().includes(q) ||
          Boolean(e.plotSplit?.plots.some((p) => p.name.toLowerCase().includes(q)))),
    );
  }, [data.expenses, from, to, subPlot, category, verification, search]);

  const totals = useMemo(() => {
    const sum = (list: ExpenseItem[]) => list.reduce((acc, e) => acc + e.amount, 0);
    const pending = filtered.filter((e) => !e.verified);
    const overhead = filtered.filter((e) => e.subPlotId === null);
    return {
      total: sum(filtered),
      count: filtered.length,
      pendingTotal: sum(pending),
      pendingCount: pending.length,
      overheadTotal: sum(overhead),
    };
  }, [filtered]);

  const filtersActive = Boolean(from || to || subPlot || category || verification || search);

  function openNew() {
    setFormInitial({
      expense_date: data.today,
      plant_id: data.form.plants.length === 1 ? data.form.plants[0].id : "",
      sub_plot_id: null,
      stage_name: null,
      category: "",
      description: "",
      amount: 0,
      receipt_url: null,
      fuel_type: null,
      fuel_price_per_liter: null,
      fuel_allocation: [],
      plot_split: null,
    });
  }

  function openEdit(e: ExpenseItem) {
    setFormInitial({
      id: e.id,
      expense_date: e.expenseDate,
      plant_id: e.plantId,
      sub_plot_id: e.subPlotId,
      stage_name: e.stageName,
      category: e.category,
      description: e.description,
      amount: e.amount,
      receipt_url: e.receiptUrl,
      fuel_type: e.fuelType,
      fuel_price_per_liter: e.fuelPricePerLiter,
      fuel_allocation: e.fuelAllocation,
      plot_split: e.plotSplit
        ? {
            mode: e.plotSplit.mode,
            plots: e.plotSplit.plots.map((p) => ({ sub_plot_id: p.subPlotId, value: (e.plotSplit!.mode === "percent" ? p.percent : p.tons) ?? Math.round(p.share * 10000) / 100 })),
          }
        : null,
    });
  }

  function toggleVerified(e: ExpenseItem) {
    setVerifyError(null);
    setBusyId(e.id);
    startTransition(async () => {
      const result = await setExpenseVerified(e.id, !e.verified);
      setBusyId(null);
      if (!result.ok) setVerifyError(result.error);
      else router.refresh();
    });
  }

  function openReceipt(e: ExpenseItem) {
    if (!e.receiptUrl) return;
    if (isPdf(e.receiptUrl)) window.open(e.receiptUrl, "_blank", "noopener");
    else setLightbox({ url: e.receiptUrl, caption: `${e.category} · ${formatBaht(e.amount)} · ${formatThaiShortDate(e.expenseDate)}` });
  }

  const formOptions =
    formInitial?.id && !data.form.plants.some((p) => p.id === formInitial.plant_id)
      ? {
          plants: [{ id: formInitial.plant_id, name: data.expenses.find((x) => x.id === formInitial.id)?.plantName ?? "" }],
          subPlots: [],
          categories: data.form.categories,
          fuelMachines: data.form.fuelMachines,
          cutters: data.form.cutters,
          machineTypes: data.form.machineTypes,
          purposes: data.form.purposes,
          cutCosts: data.form.cutCosts,
        }
      : data.form;

  const shown = filtered.slice(0, visible);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">บันทึกค่าใช้จ่าย</h1>
          <p className="mt-1 text-sm text-slate-500">{scopeName}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {extraAction}
          <Button type="button" onClick={openNew} disabled={data.form.plants.length === 0} className="w-full sm:w-auto">
            <Plus className="size-4" aria-hidden /> บันทึกค่าใช้จ่าย
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryTile icon={Wallet} label={filtersActive ? "รวมตามตัวกรอง" : "รวมทั้งหมด"} value={formatBaht(totals.total)} sub={`${formatNumber(totals.count)} รายการ`} />
        <SummaryTile
          icon={CircleDashed}
          label="รอยืนยันบิล"
          value={formatBaht(totals.pendingTotal)}
          sub={`${formatNumber(totals.pendingCount)} รายการ`}
          tone="amber"
        />
        <SummaryTile icon={Receipt} label="ค่าใช้จ่ายส่วนกลาง Plant" value={formatBaht(totals.overheadTotal)} sub="ไม่ผูกกับแปลงย่อย" tone="slate" />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-2 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative sm:col-span-2">
            <span className="sr-only">ค้นหา</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหารายละเอียด / ผู้บันทึก" className={`${inputClass} pl-9`} />
          </label>
          <select aria-label="กรองแปลงย่อย" value={subPlot} onChange={(e) => setSubPlot(e.target.value)} className={inputClass}>
            <option value="">ทุกแปลง + ส่วนกลาง</option>
            <option value={OVERHEAD}>เฉพาะส่วนกลาง Plant</option>
            {data.filterSubPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select aria-label="กรองหมวด" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
            <option value="">ทุกหมวด</option>
            {data.filterCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select aria-label="กรองสถานะบิล" value={verification} onChange={(e) => setVerification(e.target.value)} className={inputClass}>
            <option value="">ทุกสถานะบิล</option>
            <option value="pending">รอยืนยัน</option>
            <option value="verified">ยืนยันแล้ว</option>
          </select>
          <label className="flex min-w-0 items-center gap-2 text-sm text-slate-500">
            <span className="shrink-0">ตั้งแต่</span>
            <input type="date" aria-label="ตั้งแต่วันที่" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} min-w-0`} />
          </label>
          <label className="flex min-w-0 items-center gap-2 text-sm text-slate-500">
            <span className="shrink-0">ถึง</span>
            <input type="date" aria-label="ถึงวันที่" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} min-w-0`} />
          </label>
          {filtersActive && (
            <button
              type="button"
              onClick={() => {
                setFrom("");
                setTo("");
                setSubPlot("");
                setCategory("");
                setVerification("");
                setSearch("");
              }}
              className="inline-flex items-center gap-1 justify-self-start text-sm font-medium text-emerald-700 hover:underline sm:col-span-2 lg:col-span-4"
            >
              <RotateCcw className="size-3.5" aria-hidden /> ล้างตัวกรอง
            </button>
          )}
        </div>

        {verifyError && (
          <p role="alert" className="mx-4 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {verifyError}
          </p>
        )}

        {filtered.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">
            {data.expenses.length === 0 ? "ยังไม่มีการบันทึกค่าใช้จ่าย" : "ไม่มีรายการที่ตรงกับตัวกรอง"}
          </p>
        ) : (
          <>
            {/* Desktop ledger */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left font-medium">วันที่</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">แปลง</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">หมวด / รายละเอียด</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">จำนวนเงิน</th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">ใบเสร็จ</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">สถานะบิล</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((e) => (
                    <tr key={e.id} id={`exp-${e.id}`} className={clsx("align-top hover:bg-slate-50/60", focusId === e.id && "bg-amber-50 ring-2 ring-amber-300 ring-inset")}>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">{formatThaiShortDate(e.expenseDate)}</td>
                      <td className="px-3 py-3">
                        <PlotLabel e={e} />
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-900">{e.category}</p>
                        {e.description && <p className="text-xs text-slate-500">{e.description}</p>}
                        <FuelDetails e={e} cutters={data.form.cutters} cutCosts={data.form.cutCosts} />
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {e.stageName ? `${e.stageName} · ` : ""}โดย {e.deliveryId ? "ระบบ (จากการขาย)" : (e.creatorName ?? "ไม่ระบุ")}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">{formatBahtExact(e.amount)}</td>
                      <td className="px-3 py-3 text-center">
                        <ReceiptThumb e={e} onOpen={() => openReceipt(e)} />
                      </td>
                      <td className="px-3 py-3">
                        <VerifyState e={e} hoursLeft={staffHoursLeft(e)} role={role} />
                      </td>
                      <td className="px-4 py-2">
                        <RowActions
                          e={e}
                          isAdminLike={isAdminLike}
                          busy={busyId === e.id}
                          onVerify={() => toggleVerified(e)}
                          onEdit={canEdit(e) ? () => openEdit(e) : undefined}
                          onDelete={canDelete(e) ? () => setToDelete(e) : undefined}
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
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatBahtExact(totals.total)}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {shown.map((e) => (
                <li key={e.id} id={`exp-${e.id}`} className={clsx("flex gap-3 p-4", focusId === e.id && "bg-amber-50 ring-2 ring-amber-300 ring-inset")}>
                  <ReceiptThumb e={e} onOpen={() => openReceipt(e)} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-slate-900">{e.category}</p>
                      <p className="font-semibold tabular-nums whitespace-nowrap text-slate-900">{formatBahtExact(e.amount)}</p>
                    </div>
                    {e.description && <p className="text-sm text-slate-600">{e.description}</p>}
                    <FuelDetails e={e} cutters={data.form.cutters} cutCosts={data.form.cutCosts} />
                    <p className="text-xs text-slate-500">
                      {formatThaiShortDate(e.expenseDate)} ·{" "}
                      {e.plotSplit ? <SplitPlots e={e} /> : e.subPlotName ? <PlotLink id={e.subPlotId} name={e.subPlotName} /> : "ส่วนกลาง Plant"} · {e.plantCode}
                      {e.stageName ? ` · ${e.stageName}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <VerifyState e={e} hoursLeft={staffHoursLeft(e)} role={role} />
                      <RowActions
                        e={e}
                        isAdminLike={isAdminLike}
                        busy={busyId === e.id}
                        onVerify={() => toggleVerified(e)}
                        onEdit={canEdit(e) ? () => openEdit(e) : undefined}
                        onDelete={canDelete(e) ? () => setToDelete(e) : undefined}
                      />
                    </div>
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

      {data.truncated && (
        <p className="text-center text-xs text-slate-400">แสดง 2,000 รายการล่าสุด เลือก Plant ที่หัวเว็บเพื่อดูเฉพาะ Plant นั้น</p>
      )}

      <Modal
        open={formInitial !== null}
        onClose={() => setFormInitial(null)}
        title={formInitial?.id ? "แก้ไขค่าใช้จ่าย" : "บันทึกค่าใช้จ่าย"}
        description="เลือกแปลงย่อย หรือ “ส่วนกลาง Plant” สำหรับค่าใช้จ่ายที่ไม่ผูกกับแปลงใด"
        size="lg"
      >
        {formInitial && (
          <ExpenseForm
            key={formInitial.id ?? "new"}
            initial={formInitial}
            options={formOptions}
            onDone={() => {
              setFormInitial(null);
              router.refresh();
            }}
            onCancel={() => setFormInitial(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="ลบค่าใช้จ่าย"
        message={
          toDelete && (
            <>
              ต้องการลบ <strong>{toDelete.category}</strong> {formatBahtExact(toDelete.amount)} ({formatThaiShortDate(toDelete.expenseDate)}) ใช่หรือไม่?
            </>
          )
        }
        onConfirm={() => deleteExpense(toDelete?.id ?? "")}
        onDone={() => router.refresh()}
      />

      <Lightbox image={lightbox} onClose={closeLightbox} />
    </div>
  );
}

function SummaryTile({
  icon: Icon,
  label,
  value,
  sub,
  tone = "emerald",
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  sub: string;
  tone?: "emerald" | "amber" | "slate";
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span
        className={clsx(
          "grid size-10 shrink-0 place-items-center rounded-xl",
          tone === "emerald" && "bg-emerald-50 text-emerald-700",
          tone === "amber" && "bg-amber-50 text-amber-700",
          tone === "slate" && "bg-slate-100 text-slate-700",
        )}
      >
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

/** Step 24: plots of a split bill, e.g. "A1-1 60% (฿600) · A1-2 40% (฿400)" */
function SplitPlots({ e }: { e: ExpenseItem }) {
  if (!e.plotSplit) return null;
  const unit = (p: NonNullable<ExpenseItem["plotSplit"]>["plots"][number]) =>
    e.plotSplit!.mode === "tons" && p.tons != null
      ? `${p.tons.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน`
      : `${(p.percent ?? p.share * 100).toLocaleString("th-TH", { maximumFractionDigits: 2 })}%`;
  return (
    <span>
      {e.plotSplit.plots.map((p, i) => (
        <span key={p.subPlotId} className="whitespace-nowrap">
          {i > 0 && " · "}
          <PlotLink id={p.subPlotId} name={p.name} /> {unit(p)} ({formatBaht(p.amount)})
        </span>
      ))}
    </span>
  );
}

function PlotLabel({ e }: { e: ExpenseItem }) {
  if (e.plotSplit)
    return (
      <>
        <p className="text-xs font-medium text-emerald-800">แบ่ง {e.plotSplit.plots.length} แปลง ({e.plotSplit.mode === "tons" ? "ตามตัน" : "ตาม %"})</p>
        <p className="text-xs text-slate-700">
          <SplitPlots e={e} />
        </p>
        <p className="text-xs text-slate-500">{e.plantName}</p>
      </>
    );
  return e.subPlotName ? (
    <>
      <p className="text-slate-800"><PlotLink id={e.subPlotId} name={e.subPlotName} /></p>
      <p className="text-xs text-slate-500">{e.plantName}</p>
    </>
  ) : (
    <>
      <span className="inline-flex rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">ส่วนกลาง Plant</span>
      <p className="mt-0.5 text-xs text-slate-500">{e.plantName}</p>
    </>
  );
}

function ReceiptThumb({ e, onOpen }: { e: ExpenseItem; onOpen: () => void }) {
  if (!e.receiptUrl) {
    return (
      <span className="inline-grid size-12 shrink-0 place-items-center rounded-lg border border-dashed border-slate-200 text-[10px] text-slate-400">
        ไม่มี
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className="inline-grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-slate-500 hover:ring-2 hover:ring-emerald-400"
      aria-label={`ดูใบเสร็จ ${e.category}`}
    >
      {isPdf(e.receiptUrl) ? (
        <FileText className="size-6" aria-hidden />
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={e.receiptUrl} alt="" loading="lazy" className="size-full object-cover" />
      )}
    </button>
  );
}

function VerifyState({ e, hoursLeft, role }: { e: ExpenseItem; hoursLeft: number | null; role: Role }) {
  if (e.deliveryId) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-600/20 ring-inset"
        title="ลงให้อัตโนมัติจากการขาย แก้ที่รายการขายหรืออัตราค่าหญ้าในหน้าจัดการ Plant"
      >
        <Lock className="size-3.5" aria-hidden /> อัตโนมัติจากการขาย
      </span>
    );
  }
  return (
    <div className="space-y-1">
      {e.verified ? (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-600/20 ring-inset"
          title={e.verifiedByName ? `ยืนยันโดย ${e.verifiedByName}` : undefined}
        >
          <BadgeCheck className="size-3.5" aria-hidden /> ยืนยันแล้ว
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20 ring-inset">
          <CircleDashed className="size-3.5" aria-hidden /> รอยืนยัน
        </span>
      )}
      {role === "staff" &&
        (hoursLeft !== null ? (
          <p className="text-[11px] text-slate-400">แก้ไขได้อีก {hoursLeft} ชม.</p>
        ) : (
          <p className="inline-flex items-center gap-1 text-[11px] text-slate-400">
            <Lock className="size-3" aria-hidden /> ล็อกแล้ว
          </p>
        ))}
    </div>
  );
}

function RowActions({
  e,
  isAdminLike,
  busy,
  onVerify,
  onEdit,
  onDelete,
}: {
  e: ExpenseItem;
  isAdminLike: boolean;
  busy: boolean;
  onVerify: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  if (e.deliveryId) return null;
  return (
    <div className="flex items-center justify-end gap-1">
      {isAdminLike &&
        (e.verified ? (
          <button
            type="button"
            onClick={onVerify}
            disabled={busy}
            className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            ยกเลิกยืนยัน
          </button>
        ) : (
          <Button type="button" onClick={onVerify} pending={busy} className="px-3 py-1.5 text-xs">
            <BadgeCheck className="size-3.5" aria-hidden /> ยืนยันบิล
          </Button>
        ))}
      {onEdit && (
        <button type="button" onClick={onEdit} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label={`แก้ไข ${e.category} ${e.description}`}>
          <Pencil className="size-4" />
        </button>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} className="grid size-8 place-items-center rounded-lg text-rose-600 hover:bg-rose-50" aria-label={`ลบ ${e.category} ${e.description}`}>
          <Trash2 className="size-4" />
        </button>
      )}
    </div>
  );
}

function formatDecimal(n: number, digits: number): string {
  return n.toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function FuelDetails({ e, cutters, cutCosts }: { e: ExpenseItem; cutters: string[]; cutCosts: CutCostMap }) {
  if (!e.fuelType && e.fuelAllocation.length === 0) return null;
  const liters = e.fuelPricePerLiter ? e.amount / e.fuelPricePerLiter : null;
  const cutterFuel = e.fuelAllocation.filter((a) => cutters.includes(a.machine)).reduce((s, a) => s + a.amount, 0);
  const day = cutterFuel > 0 ? cutCosts[e.expenseDate] : undefined;
  return (
    <div className="mt-1 space-y-1">
      <p className="text-xs text-amber-800">
        {[
          e.fuelType,
          e.fuelPricePerLiter ? `${formatDecimal(e.fuelPricePerLiter, 2)} บ./ลิตร` : null,
          liters ? `≈ ${formatDecimal(liters, 1)} ลิตร` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {e.fuelAllocation.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {e.fuelAllocation.map((a) => (
            <li key={a.machine} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
              {a.machine} {formatBahtExact(a.amount)}
              {a.note && <span className="text-slate-500"> · {a.note}</span>}
            </li>
          ))}
        </ul>
      )}
      {cutterFuel > 0 && (
        <p className="inline-block rounded-md bg-amber-50 px-2 py-0.5 text-[11px] text-amber-900 ring-1 ring-amber-200">
          {day?.perTon != null ? (
            <>
              ค่าตัดวันนั้น <strong>{formatBahtExact(day.perTon)}/ตัน</strong> (น้ำมันรถตัดทั้งวัน {formatBahtExact(day.fuel)} ÷{" "}
              {formatDecimal(day.tons, 3)} ตัน{day.tonSource === "delivery" ? "ที่ส่งลูกค้า" : "เก็บเกี่ยว"})
            </>
          ) : (
            <>ค่าตัด บาท/ตัน: ยังไม่มีตันของวันนี้ (ไม่มีรายการขาย/เก็บเกี่ยววันเดียวกัน)</>
          )}
        </p>
      )}
    </div>
  );
}
