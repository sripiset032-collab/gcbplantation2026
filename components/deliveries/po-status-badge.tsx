import clsx from "clsx";
import { CircleDashed, FileCheck2, ReceiptText } from "lucide-react";

export function PoStatusBadge({ status }: { status: string }) {
  const pending = status === "รอหลักฐาน PO";
  const attached = status === "แนบ PO เรียบร้อย";
  const Icon = pending ? CircleDashed : attached ? FileCheck2 : ReceiptText;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        pending && "bg-amber-50 text-amber-800 ring-amber-600/20",
        attached && "bg-sky-50 text-sky-800 ring-sky-600/20",
        !pending && !attached && "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {status}
    </span>
  );
}
