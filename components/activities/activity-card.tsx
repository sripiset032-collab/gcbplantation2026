import { CalendarDays, ImageOff, Pencil, Trash2, UserRound } from "lucide-react";
import { ActivityStatusBadge } from "@/components/activities/status-badge";
import { VarianceBadge } from "@/components/ui/variance-badge";
import type { ActivityItem } from "@/lib/activities";
import { formatPercent, formatThaiShortDate } from "@/lib/format";

export function ActivityCard({
  activity,
  onOpenPhoto,
  onEdit,
  onDelete,
}: {
  activity: ActivityItem;
  onOpenPhoto: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const a = activity;
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {a.photoUrl ? (
        <button type="button" onClick={onOpenPhoto} className="group relative block aspect-[16/10] w-full overflow-hidden bg-slate-100" aria-label={`ดูรูป ${a.taskName}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.photoUrl} alt={a.taskName} loading="lazy" className="size-full object-cover transition group-hover:scale-105" />
        </button>
      ) : (
        <div className="flex h-11 w-full items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-4 text-xs text-slate-400">
          <ImageOff className="size-4" aria-hidden /> ไม่มีรูปหน้างาน
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
            {a.stageIndex + 1}. {a.stageName}
          </span>
          <ActivityStatusBadge status={a.status} />
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">{a.taskName}</h3>
          <p className="text-xs text-slate-500">
            {a.subPlotName} · {a.plantName}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-sky-50/70 px-2.5 py-2">
            <dt className="text-sky-800/80">แผน</dt>
            <dd className="flex items-center gap-1 font-medium text-slate-800">
              <CalendarDays className="size-3.5 text-sky-700" aria-hidden />
              {a.planDate ? formatThaiShortDate(a.planDate) : "–"}
            </dd>
            <dd className="tabular-nums text-sky-800">{formatPercent(a.planPercent)}</dd>
          </div>
          <div className="rounded-lg bg-emerald-50/70 px-2.5 py-2">
            <dt className="text-emerald-800/80">จริง</dt>
            <dd className="flex items-center gap-1 font-medium text-slate-800">
              <CalendarDays className="size-3.5 text-emerald-700" aria-hidden />
              {a.actualDate ? formatThaiShortDate(a.actualDate) : "–"}
            </dd>
            <dd className="tabular-nums text-emerald-800">{formatPercent(a.actualPercent)}</dd>
          </div>
        </dl>

        <div>
          <VarianceBadge percent={a.variancePercent || (a.varianceDays ?? 0)} label={a.varianceLabel} />
        </div>

        <footer className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs text-slate-400">
            <UserRound className="size-3.5 shrink-0" aria-hidden />
            {a.creatorName ?? "ไม่ระบุผู้บันทึก"}
          </span>
          <span className="flex shrink-0 gap-1">
            {onEdit && (
              <button type="button" onClick={onEdit} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label={`แก้ไข ${a.taskName}`}>
                <Pencil className="size-4" />
              </button>
            )}
            {onDelete && (
              <button type="button" onClick={onDelete} className="grid size-8 place-items-center rounded-lg text-rose-600 hover:bg-rose-50" aria-label={`ลบ ${a.taskName}`}>
                <Trash2 className="size-4" />
              </button>
            )}
          </span>
        </footer>
      </div>
    </article>
  );
}
