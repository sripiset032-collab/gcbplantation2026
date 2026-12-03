import clsx from "clsx";
import { CircleCheck, Clock, TriangleAlert } from "lucide-react";

export function ActivityStatusBadge({ status }: { status: string }) {
  const done = status === "เสร็จสิ้น";
  const late = status === "ล่าช้า";
  const Icon = done ? CircleCheck : late ? TriangleAlert : Clock;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        done && "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
        late && "bg-rose-50 text-rose-700 ring-rose-600/20",
        !done && !late && "bg-sky-50 text-sky-800 ring-sky-600/20",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {status}
    </span>
  );
}
