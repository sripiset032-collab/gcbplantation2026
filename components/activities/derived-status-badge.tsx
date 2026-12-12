import clsx from "clsx";
import { Ban, CircleCheck, CircleDashed, CirclePause, Clock, TriangleAlert } from "lucide-react";
import { DERIVED_LABEL, type DerivedStatus } from "@/lib/activity-dashboard";

const STYLE: Record<DerivedStatus, string> = {
  done: "bg-[#E8F5EE] text-[#064E3B] ring-[#10B981]/30",
  active: "bg-sky-50 text-sky-800 ring-sky-600/20",
  planned: "bg-slate-100 text-slate-600 ring-slate-400/30",
  overdue: "bg-red-50 text-[#DC2626] ring-red-500/25",
  hold: "bg-amber-50 text-amber-800 ring-amber-500/25",
  cancelled: "bg-slate-100 text-slate-500 line-through ring-slate-400/30",
};
const ICON = { done: CircleCheck, active: Clock, planned: CircleDashed, overdue: TriangleAlert, hold: CirclePause, cancelled: Ban } as const;

/** Step 29: สถานะที่คำนวณจากวันแผน (ล่าช้า = เลยวันแผนแล้วยังไม่เสร็จ) */
export function DerivedStatusBadge({ status, late }: { status: DerivedStatus; late?: number | null }) {
  const Icon = ICON[status];
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset", STYLE[status])}>
      <Icon className="size-3.5" aria-hidden />
      {DERIVED_LABEL[status]}
      {status === "overdue" && late ? ` ${late} วัน` : ""}
    </span>
  );
}
