import Link from "next/link";
import { CalendarDays, Fuel, ImageOff, Pencil, Trash2, UserRound } from "lucide-react";
import { ActivityStatusBadge } from "@/components/activities/status-badge";
import { VarianceBadge } from "@/components/ui/variance-badge";
import type { ActivityEntry } from "@/lib/activities";
import type { CutCostDay } from "@/lib/cut-cost";
import { formatPercent, formatThaiShortDate } from "@/lib/format";
import { PlotLink } from "@/components/plots/plot-link";

const fmt = (x: number, d = 2) => x.toLocaleString("th-TH", { maximumFractionDigits: d });

export function ActivityCard({
  activity,
  cutCost,
  onOpenPhoto,
  onEdit,
  onDelete,
}: {
  activity: ActivityEntry;
  /** ค่าตัดของวันที่ตัด (เฉพาะกิจกรรมที่มีตัน) */
  cutCost?: CutCostDay | null;
  onOpenPhoto: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const a = activity;
  return (
    <article id={`act-${a.key}`} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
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
          {a.deliveryId && (
            <Link
              href={`/deliveries?focus=${a.deliveryId}`}
              className="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200 ring-inset hover:bg-sky-100"
            >
              อัตโนมัติจากการส่งมอบ
            </Link>
          )}
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">{a.taskName}</h3>
          <p className="text-xs text-slate-500">
            {a.plots.length === 1 ? <PlotLink id={a.plots[0].subPlotId} name={a.plots[0].subPlotName} /> : `${a.plots.length} แปลง`} · {a.plantName}
            {a.totalArea > 0 && ` · ทำแล้ว ${fmt(a.doneRai)}/${fmt(a.totalArea)} ไร่`}
          </p>
        </div>

        {(a.plots.length > 1 || a.totalTons !== null) && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 text-xs">
            {a.plots.map((p) => {
              const rai = p.actualRai && p.actualRai > 0 ? p.actualRai : p.areaRai;
              return (
                <li key={p.id} className="flex items-baseline justify-between gap-2 px-2.5 py-1.5">
                  <PlotLink id={p.subPlotId} name={p.subPlotName} className="min-w-0 truncate text-slate-700" />
                  <span className="shrink-0 text-right text-slate-500 tabular-nums">
                    {p.actualRai !== null ? `${fmt(p.actualRai)} ไร่` : formatPercent(p.actualPercent)}
                    {p.tons !== null && (
                      <>
                        {" · "}
                        <span className="font-medium text-slate-800">{p.tonsEstimated && "≈ "}{fmt(p.tons, 3)} ตัน{p.tonsEstimated && " (ประมาณ)"}</span>
                        {rai > 0 && p.tons > 0 && <span className="text-emerald-700"> · {fmt(p.tons / rai)} ตัน/ไร่</span>}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {a.totalTons !== null && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-emerald-50 px-2.5 py-2">
              <p className="text-emerald-800/80">ตันรวม · ตัน/ไร่</p>
              <p className="font-semibold text-emerald-950 tabular-nums">
                {fmt(a.totalTons, 3)} ตัน
                {tonsPerRai(a) !== null && <> · {fmt(tonsPerRai(a)!)}</>}
              </p>
            </div>
            <div className="rounded-lg bg-amber-50 px-2.5 py-2">
              <p className="inline-flex items-center gap-1 text-amber-800/80">
                <Fuel className="size-3" aria-hidden /> ค่าตัดวันนั้น
              </p>
              <p className="font-semibold text-amber-950 tabular-nums" title={cutCost ? `น้ำมันรถตัด ฿${fmt(cutCost.fuel)} ÷ ${fmt(cutCost.tons, 3)} ตัน (${cutCost.tonSource === "delivery" ? "ตันที่ส่งลูกค้าทั้งวัน" : "ตันเก็บเกี่ยววันนั้น"})` : undefined}>
                {cutCost?.perTon != null ? `฿${fmt(cutCost.perTon)}/ตัน` : "ยังไม่มีน้ำมันรถตัด"}
              </p>
            </div>
          </div>
        )}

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
          <VarianceBadge
            percent={a.variancePercent || (a.plots.length === 1 ? (a.plots[0].varianceDays ?? 0) : 0)}
            label={a.varianceLabel}
          />
        </div>

        <footer className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs text-slate-400">
            <UserRound className="size-3.5 shrink-0" aria-hidden />
            {a.creatorName ?? "ไม่ระบุผู้บันทึก"}
          </span>
          <span className="flex shrink-0 gap-1">
            {a.deliveryId ? (
              <Link
                href={`/deliveries?focus=${a.deliveryId}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-800 hover:bg-sky-100"
              >
                <Pencil className="size-4" aria-hidden /> แก้ที่ใบส่งมอบ
              </Link>
            ) : (
              !onEdit && <span className="text-[11px] text-slate-400">แก้ไขได้เฉพาะผู้บันทึก/ฝ่ายบัญชี</span>
            )}
            {onEdit && !a.deliveryId && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
                aria-label={`แก้ไข ${a.taskName}`}
              >
                <Pencil className="size-4" aria-hidden /> แก้ไข
              </button>
            )}
            {onDelete && !a.deliveryId && (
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

/** ตัน/ไร่ ของทั้งกิจกรรม: ตันรวม ÷ ไร่ที่ตัด (แปลงที่ไม่มีไร่ที่ตัดใช้พื้นที่ทั้งแปลง) */
function tonsPerRai(a: ActivityEntry): number | null {
  let tons = 0;
  let rai = 0;
  for (const p of a.plots) {
    if (!p.tons) continue;
    tons += p.tons;
    rai += p.actualRai && p.actualRai > 0 ? p.actualRai : p.areaRai;
  }
  return rai > 0 ? tons / rai : null;
}
