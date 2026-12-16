"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, ShieldAlert, Undo2 } from "lucide-react";
import { cancelDeleteRequest, decideDeleteRequest, requestDeleteDelivery } from "@/app/(app)/deliveries/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import type { DeleteRequest, DeleteRequestData } from "@/lib/delivery-requests";
import type { DeliveryItem } from "@/lib/deliveries";
import { formatBahtExact, formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";

const tonFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_LABEL: Record<DeleteRequest["status"], string> = {
  pending: "รออนุมัติ",
  approved: "อนุมัติ · ลบแล้ว",
  rejected: "ไม่อนุมัติ",
  cancelled: "ยกเลิกคำขอ",
};

function when(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Step 43: กล่องคำขอลบรายการขาย บนหน้าส่งมอบ
 * PM เห็นทุกคำขอและกดอนุมัติ/ไม่อนุมัติ · ผู้ขอเห็นคำขอของตัวเองและยกเลิกได้
 */
export function DeleteRequestPanel({ data, role, userId }: { data: DeleteRequestData; role: Role; userId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const [showRecent, setShowRecent] = useState(false);
  const isPM = role === "owner";

  const visible = isPM ? data.pending : data.pending.filter((r) => r.requestedBy === userId);
  const recent = isPM ? data.recent : data.recent.filter((r) => r.requestedBy === userId);
  if (!data.ready || (visible.length === 0 && recent.length === 0)) return null;

  function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "ทำรายการไม่สำเร็จ");
      else router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-amber-900">
          <ShieldAlert className="size-5" aria-hidden />
          {isPM ? "คำขอลบรายการขาย รอ Project manager อนุมัติ" : "คำขอลบของฉัน"}
          {visible.length > 0 && (
            <span className="rounded-full bg-amber-600 px-2 py-0.5 text-xs font-bold text-white">{visible.length}</span>
          )}
        </h2>
        {recent.length > 0 && (
          <button type="button" onClick={() => setShowRecent((v) => !v)} className="text-xs font-medium text-amber-800 underline-offset-2 hover:underline">
            {showRecent ? "ซ่อนประวัติ" : `ดูประวัติ 30 วัน (${recent.length})`}
          </button>
        )}
      </div>

      {visible.length === 0 && <p className="mt-2 text-sm text-amber-800">ไม่มีคำขอที่รออนุมัติ</p>}

      <ul className="mt-3 space-y-2">
        {visible.map((r) => (
          <li key={r.id} className="rounded-xl border border-amber-200 bg-white p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                {r.dnNumber}
                <span className="ml-2 font-normal text-slate-500">
                  {r.snapshot.date ? formatThaiShortDate(r.snapshot.date) : ""} · {r.snapshot.customer ?? ""}
                  {r.snapshot.tons != null && ` · ${tonFmt.format(r.snapshot.tons)} ตัน`}
                  {r.snapshot.amount != null && ` · ${formatBahtExact(r.snapshot.amount)}`}
                </span>
              </p>
              <p className="text-xs text-slate-500">
                ขอโดย {r.requesterName} · {when(r.requestedAt)}
              </p>
            </div>
            <p className="mt-1 text-sm text-slate-700">
              <span className="text-slate-500">เหตุผล:</span> {r.reason}
            </p>
            {isPM ? (
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  value={note[r.id] ?? ""}
                  onChange={(e) => setNote((n) => ({ ...n, [r.id]: e.target.value }))}
                  placeholder="หมายเหตุถึงผู้ขอ (ไม่บังคับ)"
                  className={`${inputClass} sm:flex-1`}
                  aria-label={`หมายเหตุ ${r.dnNumber}`}
                />
                <div className="flex gap-2">
                  <Button type="button" disabled={pending} onClick={() => run(() => decideDeleteRequest(r.id, true, note[r.id] ?? ""))} variant="danger">
                    <CircleCheck className="size-4" aria-hidden /> อนุมัติลบ
                  </Button>
                  <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => decideDeleteRequest(r.id, false, note[r.id] ?? ""))}>
                    <CircleX className="size-4" aria-hidden /> ไม่อนุมัติ
                  </Button>
                </div>
              </div>
            ) : (
              r.requestedBy === userId && (
                <div className="mt-2">
                  <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => cancelDeleteRequest(r.id))}>
                    <Undo2 className="size-4" aria-hidden /> ยกเลิกคำขอ
                  </Button>
                </div>
              )
            )}
          </li>
        ))}
      </ul>

      {showRecent && recent.length > 0 && (
        <ul className="mt-3 divide-y divide-amber-100 rounded-xl border border-amber-100 bg-white text-sm">
          {recent.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
              <span className="text-slate-800">
                {r.dnNumber} · {r.snapshot.customer ?? ""} <span className="text-slate-500">({r.reason})</span>
                {r.decisionNote && <span className="text-slate-500"> · PM: {r.decisionNote}</span>}
              </span>
              <span className={r.status === "approved" ? "text-red-700" : r.status === "rejected" ? "text-slate-700" : "text-slate-400"}>
                {STATUS_LABEL[r.status]} {r.decidedAt ? `· ${when(r.decidedAt)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <FormError message={error} />
    </section>
  );
}

/** หน้าต่าง "ขอลบรายการขาย" สำหรับ Plantation staff */
export function RequestDeleteDialog({ delivery, onClose }: { delivery: DeliveryItem | null; onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setReason("");
    setError(null);
    onClose();
  }

  return (
    <Modal open={delivery !== null} onClose={close} title="ขออนุมัติลบรายการขาย" size="sm">
      {delivery && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              const res = await requestDeleteDelivery(delivery.id, reason);
              if (!res.ok) setError(res.error);
              else {
                close();
                router.refresh();
              }
            });
          }}
        >
          <p className="text-sm text-slate-600">
            รายการขายที่บันทึกแล้วลบเองไม่ได้ ระบบจะส่งคำขอให้ Project manager อนุมัติก่อน
            <br />
            <strong className="text-slate-900">{delivery.dnNumber}</strong> · {delivery.customerName} · {formatBahtExact(delivery.totalAmount)}
          </p>
          <Field label="เหตุผลที่ต้องการลบ" htmlFor="ddr-reason" required>
            <textarea
              id="ddr-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="เช่น บันทึกซ้ำกับ DN-…, ใส่ลูกค้าผิด"
              className={inputClass}
              required
            />
          </Field>
          <FormError message={error} />
          <FormActions>
            <Button type="button" variant="ghost" onClick={close}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={pending || reason.trim().length < 3}>
              ส่งคำขอให้ PM
            </Button>
          </FormActions>
        </form>
      )}
    </Modal>
  );
}
