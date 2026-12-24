"use client";

import Link from "next/link";
import clsx from "clsx";
import { Copy, ImageIcon, Pencil, Trash2, MapPinned } from "lucide-react";
import { ActivityStatusBadge } from "@/components/activities/status-badge";
import { PlotLink } from "@/components/plots/plot-link";
import type { ActivityEntry } from "@/lib/activities";
import { formatThaiShortDate } from "@/lib/format";

const fmt = (x: number, d = 2) => x.toLocaleString("th-TH", { maximumFractionDigits: d });

/** Step 24c: "same work recorded twice" = same plant, stage, task name, date and plots */
export function duplicateKeyOf(a: ActivityEntry): string {
  const task = a.taskName.replace(/\s+/g, "").toLowerCase();
  const plots = a.plots.map((p) => p.subPlotId).sort().join(",");
  return [a.plantId, a.stageIndex, a.actualDate ?? a.planDate ?? "", plots, a.deliveryId ? "" : task].join("|");
}

/**
 * Keys of entries that look duplicated: identical manual records, or a manual harvest
 * on the same plot and date as a harvest made automatically from a delivery.
 */
export function findDuplicates(entries: ActivityEntry[]): Set<string> {
  const dup = new Set<string>();
  const byKey = new Map<string, ActivityEntry[]>();
  for (const a of entries) {
    if (a.deliveryId) continue;
    const k = duplicateKeyOf(a);
    byKey.set(k, [...(byKey.get(k) ?? []), a]);
  }
  for (const list of byKey.values()) if (list.length > 1) list.forEach((a) => dup.add(a.key));
  // manual harvest vs automatic one (same plot + date)
  const auto = new Set(
    entries.filter((a) => a.deliveryId).flatMap((a) => a.plots.map((p) => `${p.subPlotId}|${a.actualDate}`)),
  );
  for (const a of entries) {
    if (a.deliveryId || a.stageIndex !== 3 || !a.actualDate) continue;
    if (a.plots.some((p) => auto.has(`${p.subPlotId}|${a.actualDate}`))) dup.add(a.key);
  }
  return dup;
}

/** Compact list of activities with clear แก้ไข / ลบ buttons on every row (step 24c). */
export function ActivityList({
  entries,
  duplicates,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
  onPhoto,
}: {
  entries: ActivityEntry[];
  duplicates: Set<string>;
  canEdit: (a: ActivityEntry) => boolean;
  canDelete: boolean;
  onEdit: (a: ActivityEntry) => void;
  onDelete: (a: ActivityEntry) => void;
  onPhoto: (a: ActivityEntry) => void;
}) {
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {entries.map((a) => {
        const dup = duplicates.has(a.key);
        const date = a.actualDate ?? a.planDate;
        return (
          <li
            key={a.key}
            id={`act-${a.key}`}
            className={clsx("flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between", dup && "bg-amber-50/70")}
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm text-slate-500 tabular-nums">{date ? formatThaiShortDate(date) : "ไม่มีวันที่"}</span>
                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800">
                  {a.stageIndex + 1}. {a.stageName}
                </span>
                <span className="font-medium text-slate-900">{a.taskName}</span>
                <ActivityStatusBadge status={a.status} />
                {a.deliveryId && (
                  <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">
                    อัตโนมัติจากการส่งมอบ
                  </span>
                )}
                {a.details?.resultNote?.startsWith("รายงานจากปฏิทินงาน") && date && (
                  <Link
                    href={`/report/tasks?date=${date}`}
                    className="rounded-md bg-violet-50 px-1.5 py-0.5 text-xs font-medium text-violet-800 ring-1 ring-violet-200 ring-inset hover:bg-violet-100"
                  >
                    จากรายงานผล · ดูรายงาน/PDF
                  </Link>
                )}
                {dup && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">
                    <Copy className="size-3" aria-hidden /> อาจบันทึกซ้ำ
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-600">
                {a.plots.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && " · "}
                    <PlotLink id={p.subPlotId} name={p.subPlotName} />{" "}
                    <span className="tabular-nums text-slate-500">
                      {p.actualRai !== null ? `${fmt(p.actualRai)}` : `${fmt((p.areaRai * p.actualPercent) / 100)}`}
                      {p.areaRai > 0 ? `/${fmt(p.areaRai)} ไร่` : ` ไร่ (${fmt(p.actualPercent, 1)}%)`}
                      {p.tons !== null && ` · ${p.tonsEstimated ? "≈ " : ""}${fmt(p.tons, 3)} ตัน`}
                    </span>
                  </span>
                ))}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                ทำแล้ว {fmt(a.actualPercent, 1)}% · แผน {fmt(a.planPercent, 1)}%
                {a.totalArea > 0 && ` · ${fmt(a.doneRai)}/${fmt(a.totalArea)} ไร่`}
                {a.creatorName && ` · บันทึกโดย ${a.creatorName}`}
                {(() => {
                  const drawn = a.plots.find((p) => p.workAreas?.length);
                  return drawn ? (
                    <Link
                      href={`/map?focus=${drawn.subPlotId}&layer=work`}
                      className="ml-2 inline-flex items-center gap-0.5 text-orange-700 underline"
                    >
                      <MapPinned className="size-3" aria-hidden /> ดูพื้นที่บนแผนที่
                    </Link>
                  ) : null;
                })()}
                {a.photoUrl && (
                  <button type="button" onClick={() => onPhoto(a)} className="ml-2 inline-flex items-center gap-0.5 text-emerald-700 underline">
                    <ImageIcon className="size-3" aria-hidden /> รูป
                  </button>
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {a.deliveryId ? (
                <Link
                  href={`/deliveries?focus=${a.deliveryId}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-800 hover:bg-sky-100"
                >
                  <Pencil className="size-4" aria-hidden /> แก้ที่ใบส่งมอบ
                </Link>
              ) : (
                <>
                  {canEdit(a) ? (
                    <button
                      type="button"
                      onClick={() => onEdit(a)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <Pencil className="size-4" aria-hidden /> แก้ไข
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">แก้ได้เฉพาะผู้บันทึก/Project manager</span>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(a)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-sm font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="size-4" aria-hidden /> ลบ
                    </button>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
