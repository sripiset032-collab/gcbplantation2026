"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CircleCheck, Download, ExternalLink, FileX2, History, Pencil, RotateCcw, Trash2, X, ZoomIn } from "lucide-react";
import type { CutCostMap } from "@/lib/cut-cost";
import type { ExpenseItem } from "@/lib/expenses";
import { billStatus, checkReasons, expenseKind } from "@/lib/expense-dashboard";
import { COST_KIND_LABEL } from "@/lib/cost-kind";
import { formatBahtExact } from "@/lib/format";
import { Button } from "@/components/ui/form";
import { CategoryCell, CheckBadge, FuelDetails, PlantPlot, SplitPlots, StatusPill, isPdf, shortThaiDate } from "@/components/expenses/expense-bits";

const dateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "-";

/** Step 31: ลิ้นชักรายละเอียดด้านขวา — ไม่ออกจากหน้า ตัวกรองและตำแหน่งตารางยังอยู่เหมือนเดิม */
export function ExpenseDrawer({
  e,
  docNo,
  today,
  isAdminLike,
  busy,
  cutters,
  cutCosts,
  onClose,
  onZoom,
  onVerify,
  onEdit,
  onDelete,
}: {
  e: ExpenseItem | null;
  docNo: string;
  today: string;
  isAdminLike: boolean;
  busy: boolean;
  cutters: string[];
  cutCosts: CutCostMap;
  onClose: () => void;
  onZoom: () => void;
  onVerify: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  useEffect(() => {
    if (!e) return;
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [e, onClose]);

  if (!e) return null;
  const status = billStatus(e);
  const reasons = checkReasons(e, today);
  const liters = e.fuelPricePerLiter ? e.amount / e.fuelPricePerLiter : null;

  const rows: [string, React.ReactNode][] = [
    ["วันที่", shortThaiDate(e.expenseDate)],
    ["เลขที่เอกสาร", docNo || "-"],
    ["Plant / แปลง", <PlantPlot key="p" e={e} />],
    ["หมวดค่าใช้จ่าย", <CategoryCell key="c" name={e.category} />],
    ["ประเภทต้นทุน", COST_KIND_LABEL[expenseKind(e)]],
    ["ขั้นตอน / กิจกรรม", e.stageName ?? "-"],
    ["รายละเอียด", e.description || "-"],
  ];
  if (liters) rows.push(["ปริมาณ × ราคาต่อหน่วย", `${liters.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ลิตร × ${formatBahtExact(e.fuelPricePerLiter!)}`]);

  return createPortal(
    <div className="fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true" aria-label="รายละเอียดค่าใช้จ่าย">
      <button type="button" className="absolute inset-0 bg-slate-900/30 backdrop-blur-[1px]" onClick={onClose} aria-label="ปิด" />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-gradient-to-r from-[#064E3B] to-[#007D60] px-5 py-4 text-white">
          <div className="min-w-0">
            <p className="text-xs text-emerald-100">รายละเอียดค่าใช้จ่าย</p>
            <p className="truncate text-lg font-bold">{e.category}</p>
            <p className="text-2xl font-bold tabular-nums">{formatBahtExact(e.amount)}</p>
          </div>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="ปิด">
            <X className="size-5" />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill e={e} />
            <CheckBadge reasons={reasons} />
          </div>
          {reasons.length > 0 && (
            <ul className="list-disc rounded-lg border border-red-100 bg-red-50 py-2 pr-3 pl-7 text-sm text-red-700">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}

          {/* ใบเสร็จ */}
          <section>
            <h3 className="mb-2 text-sm font-semibold text-[#0F172A]">ใบเสร็จ / เอกสาร</h3>
            {e.deliveryId ? (
              <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">รายการอัตโนมัติจากการขาย อ้างอิงใบส่งสินค้า {docNo || ""} (ไม่ต้องแนบใบเสร็จ)</p>
            ) : e.receiptUrl ? (
              <div className="space-y-2">
                {isPdf(e.receiptUrl) ? (
                  <iframe src={e.receiptUrl} title="ใบเสร็จ PDF" className="h-72 w-full rounded-lg border border-[#E2E8F0]" loading="lazy" />
                ) : (
                  <button type="button" onClick={onZoom} className="group relative block w-full overflow-hidden rounded-lg border border-[#E2E8F0] bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={e.receiptUrl} alt="ใบเสร็จ" loading="lazy" className="max-h-72 w-full object-contain" />
                    <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs text-white">
                      <ZoomIn className="size-3.5" /> ขยาย
                    </span>
                  </button>
                )}
                <div className="flex gap-2">
                  <a href={e.receiptUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-sm text-[#0F172A] hover:bg-slate-50">
                    <ExternalLink className="size-4" /> เปิดดู
                  </a>
                  <a href={e.receiptUrl} download className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-sm text-[#0F172A] hover:bg-slate-50">
                    <Download className="size-4" /> ดาวน์โหลด
                  </a>
                </div>
              </div>
            ) : (
              <p className="flex items-center gap-2 rounded-lg border border-dashed border-red-200 bg-red-50/60 px-3 py-3 text-sm text-red-700">
                <FileX2 className="size-5" /> ยังไม่มีใบเสร็จ{onEdit ? " — กด “แก้ไข” เพื่อแนบรูปหรือ PDF" : ""}
              </p>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-[#0F172A]">ข้อมูลค่าใช้จ่าย</h3>
            <dl className="divide-y divide-[#EEF2F6] rounded-lg border border-[#E2E8F0] text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[130px_1fr] gap-2 px-3 py-2">
                  <dt className="text-[#64748B]">{k}</dt>
                  <dd className="min-w-0 text-[#0F172A]">{v}</dd>
                </div>
              ))}
              <div className="grid grid-cols-[130px_1fr] gap-2 px-3 py-2">
                <dt className="text-[#64748B]">จำนวนเงิน</dt>
                <dd className="font-semibold tabular-nums">{formatBahtExact(e.amount)}</dd>
              </div>
              <div className="grid grid-cols-[130px_1fr] gap-2 px-3 py-2">
                <dt className="text-[#64748B]">VAT</dt>
                <dd className="text-[#64748B]">ไม่ระบุ (ระบบยังไม่เก็บ VAT แยก)</dd>
              </div>
            </dl>
            {e.plotSplit && (
              <p className="mt-2 rounded-lg bg-[#F4F8F5] px-3 py-2 text-xs text-[#334155]">
                แบ่ง {e.plotSplit.plots.length} แปลง ({e.plotSplit.mode === "tons" ? "ตามตัน" : "ตาม %"}): <SplitPlots e={e} />
              </p>
            )}
            {(e.fuelType || e.fuelAllocation.length > 0) && (
              <div className="mt-2 rounded-lg bg-amber-50/50 px-3 py-2">
                <FuelDetails e={e} cutters={cutters} cutCosts={cutCosts} />
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
              <History className="size-4 text-[#007D60]" /> ประวัติ
            </h3>
            <ol className="space-y-2 border-l-2 border-[#E8F5E9] pl-4 text-sm">
              <li>
                <span className="text-[#64748B]">{dateTime(e.createdAt)}</span> · บันทึกโดย {e.deliveryId ? "ระบบ (จากการขาย)" : (e.creatorName ?? "ไม่ระบุ")}
              </li>
              {status === "verified" && (
                <li>
                  <span className="text-[#64748B]">{dateTime(e.verifiedAt)}</span> · ยืนยันบิลโดย {e.verifiedByName ?? "ไม่ระบุ"}
                </li>
              )}
              {status === "pending" && <li className="text-[#D97706]">รอ Project manager ยืนยันบิล</li>}
            </ol>
          </section>
        </div>

        {status !== "auto" && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] px-5 py-3">
            {isAdminLike &&
              (status === "pending" ? (
                <Button type="button" onClick={onVerify} pending={busy} className="bg-[#007D60]">
                  <CircleCheck className="size-4" /> ยืนยันบิล
                </Button>
              ) : (
                <Button type="button" variant="secondary" onClick={onVerify} pending={busy} title="ยกเลิกยืนยัน เพื่อให้ผู้บันทึกแก้ไขได้">
                  <RotateCcw className="size-4" /> ยกเลิกยืนยัน / ขอแก้ไข
                </Button>
              ))}
            {onEdit && (
              <Button type="button" variant="secondary" onClick={onEdit}>
                <Pencil className="size-4" /> แก้ไข
              </Button>
            )}
            {onDelete && (
              <Button type="button" variant="ghost" onClick={onDelete} className="ml-auto text-rose-600 hover:bg-rose-50">
                <Trash2 className="size-4" /> ลบ
              </Button>
            )}
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  );
}
