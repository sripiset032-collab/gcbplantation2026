import clsx from "clsx";
import { CircleCheck, CircleDashed, CircleDollarSign, Clock3, FileCheck2, ReceiptText, TriangleAlert } from "lucide-react";
import type { PaymentStatus } from "@/lib/delivery-status";

const badge = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ring-1 ring-inset";

/** สถานะเอกสาร PO (ค่าจากระบบเดิม: รอหลักฐาน PO / แนบ PO เรียบร้อย / วางบิลแล้ว) */
export function PoStatusBadge({ status }: { status: string }) {
  const pending = status === "รอหลักฐาน PO";
  const attached = status === "แนบ PO เรียบร้อย";
  const billed = status === "วางบิลแล้ว";
  const Icon = pending ? CircleDashed : attached ? FileCheck2 : ReceiptText;
  return (
    <span
      className={clsx(
        badge,
        pending && "bg-amber-50 text-amber-700 ring-amber-500/30",
        attached && "bg-[#E8F5EE] text-[#007F5F] ring-[#007F5F]/25",
        billed && "bg-[#064E3B] text-white ring-[#064E3B]",
        !pending && !attached && !billed && "bg-slate-100 text-slate-600 ring-slate-300",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {status}
    </span>
  );
}

/** ป้ายเทา: ยังไม่มีเลขที่ PO */
export function NoPoNumberBadge() {
  return <span className={clsx(badge, "bg-slate-100 text-slate-500 ring-slate-200 font-medium")}>ไม่มีเลขที่ PO</span>;
}

/** สถานะการชำระเงิน (แยกจาก PO) */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const Icon = status === "ชำระแล้ว" ? CircleCheck : status === "ชำระบางส่วน" ? CircleDollarSign : status === "เกินกำหนดชำระ" ? TriangleAlert : Clock3;
  return (
    <span
      className={clsx(
        badge,
        status === "รอชำระเงิน" && "bg-amber-50 text-amber-700 ring-amber-500/30",
        status === "ชำระแล้ว" && "bg-[#E8F5EE] text-[#007F5F] ring-[#007F5F]/25",
        status === "ชำระบางส่วน" && "bg-blue-50 text-blue-700 ring-blue-500/25",
        status === "เกินกำหนดชำระ" && "bg-red-50 text-[#DC2626] ring-red-500/30",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {status}
    </span>
  );
}
