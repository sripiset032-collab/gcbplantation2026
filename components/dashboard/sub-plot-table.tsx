import clsx from "clsx";
import { Building2 } from "lucide-react";
import { DualProgress, ProgressLegend } from "@/components/ui/progress";
import { VarianceBadge } from "@/components/ui/variance-badge";
import type { PlantTableGroup, Totals } from "@/lib/dashboard";
import { formatBaht, formatNumber, formatTonNumber, formatPercent, percentOf } from "@/lib/format";
import { PlotLink } from "@/components/plots/plot-link";

function Money({ value, strong = false }: { value: number; strong?: boolean }) {
  return <span className={clsx("tabular-nums", strong && "font-semibold")}>{formatBaht(value)}</span>;
}

function Profit({ value, strong = false }: { value: number | null; strong?: boolean }) {
  if (value === null) return null;
  return (
    <span
      className={clsx(
        "tabular-nums",
        strong && "font-semibold",
        value < 0 ? "text-rose-700" : "text-emerald-700",
      )}
    >
      {formatBaht(value)}
    </span>
  );
}

function TotalsRow({
  label,
  totals,
  showProfit,
  variant,
}: {
  label: string;
  totals: Totals;
  showProfit: boolean;
  variant: "subtotal" | "grand";
}) {
  return (
    <tr
      className={clsx(
        variant === "grand" ? "bg-slate-900 text-white" : "bg-slate-50 font-medium text-slate-800",
      )}
    >
      <th scope="row" className="sticky left-0 z-10 bg-inherit px-4 py-3 text-left font-semibold">
        {label}
      </th>
      <td className="px-3 py-3 text-right tabular-nums">{formatNumber(totals.areaRai)}</td>
      <td className="px-3 py-3" />
      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
        {formatTonNumber(totals.deliveredTons)} / {formatTonNumber(totals.targetTons)}
      </td>
      <td className="px-3 py-3 text-right">
        <Money value={totals.totalCost} strong />
      </td>
      <td className="px-3 py-3 text-right">
        <Money value={totals.targetRevenue} />
      </td>
      <td className="px-3 py-3 text-right">
        <Money value={totals.actualRevenue} strong />
      </td>
      {showProfit && (
        <td className="px-4 py-3 text-right">
          {variant === "grand" && totals.netProfit !== null ? (
            <span className="font-semibold tabular-nums">{formatBaht(totals.netProfit)}</span>
          ) : (
            <Profit value={totals.netProfit} strong />
          )}
        </td>
      )}
    </tr>
  );
}

export function SubPlotTable({
  groups,
  grandTotal,
  showProfit,
}: {
  groups: PlantTableGroup[];
  grandTotal: Totals;
  showProfit: boolean;
}) {
  const columnCount = showProfit ? 8 : 7;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">ตารางสรุปแปลงย่อย & ค่าใช้จ่ายส่วนกลาง</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            ต้นทุนรวมของแต่ละ Plant รวมค่าใช้จ่ายส่วนกลางแล้ว
          </p>
        </div>
        <ProgressLegend />
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-left font-medium">
                แปลงย่อย
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                พื้นที่ (ไร่)
              </th>
              <th scope="col" className="px-3 py-3 text-left font-medium">
                ความคืบหน้า (จริง / แผน)
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                ตันจริง / เป้า
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                ต้นทุนรวม
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                แผนรายได้
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                รายได้จริง
              </th>
              {showProfit && (
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  กำไรสุทธิ
                </th>
              )}
            </tr>
          </thead>

          {groups.map((group) => (
            <tbody key={group.plantId} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr className="bg-emerald-50/60">
                <th
                  scope="colgroup"
                  colSpan={columnCount}
                  className="px-4 py-2.5 text-left text-sm font-semibold text-emerald-900"
                >
                  <span className="inline-flex items-center gap-2">
                    <Building2 className="size-4" aria-hidden />
                    {group.name}
                    {group.managerName && (
                      <span className="font-normal text-emerald-800/70">· ผู้จัดการ {group.managerName}</span>
                    )}
                  </span>
                </th>
              </tr>

              {group.rows.length === 0 && (
                <tr>
                  <td colSpan={columnCount} className="px-4 py-4 text-center text-sm text-slate-400">
                    ยังไม่มีแปลงย่อยใน Plant นี้
                  </td>
                </tr>
              )}

              {group.rows.map((row) => {
                const budgetPct = percentOf(row.totalCost, row.budget);
                return (
                  <tr key={row.subPlotId} className="align-top hover:bg-slate-50/70">
                    <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-normal">
                      <p className="font-medium text-slate-900"><PlotLink id={row.subPlotId} name={row.name} /></p>
                      <p className="text-xs text-slate-500">{row.cropType}</p>
                    </th>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {formatNumber(row.areaRai)}
                    </td>
                    <td className="space-y-1.5 px-3 py-3">
                      <DualProgress actual={row.actualPercent} plan={row.planPercent} />
                      <VarianceBadge percent={row.variancePercent} label={row.varianceLabel} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap text-slate-700">
                      {formatTonNumber(row.deliveredTons)} / {formatTonNumber(row.targetTons)}
                      <p className="text-xs text-slate-400">
                        {formatPercent(percentOf(row.deliveredTons, row.targetTons))}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-900">
                      <Money value={row.totalCost} />
                      <p
                        className={clsx(
                          "text-xs tabular-nums",
                          budgetPct > 100 ? "text-rose-600" : "text-slate-400",
                        )}
                      >
                        {formatPercent(budgetPct)} ของงบ
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600">
                      <Money value={row.targetRevenue} />
                    </td>
                    <td className="px-3 py-3 text-right text-slate-900">
                      <Money value={row.actualRevenue} />
                    </td>
                    {showProfit && (
                      <td className="px-4 py-3 text-right">
                        <Profit value={row.netProfit} />
                      </td>
                    )}
                  </tr>
                );
              })}

              <tr className="bg-amber-50">
                <th scope="row" className="sticky left-0 z-10 bg-amber-50 px-4 py-3 text-left font-normal">
                  <p className="font-medium text-amber-900">ค่าใช้จ่ายส่วนกลาง Plant</p>
                  <p className="text-xs text-amber-800/70">ไม่ผูกกับแปลงย่อยใด</p>
                </th>
                <td className="px-3 py-3 text-right text-slate-400">–</td>
                <td className="px-3 py-3 text-slate-400">–</td>
                <td className="px-3 py-3 text-right text-slate-400">–</td>
                <td className="px-3 py-3 text-right text-slate-900">
                  <Money value={group.overheadCost} />
                </td>
                <td className="px-3 py-3 text-right text-slate-400">–</td>
                <td className="px-3 py-3 text-right text-slate-400">–</td>
                {showProfit && (
                  <td className="px-4 py-3 text-right">
                    <Profit value={group.overheadProfit} />
                  </td>
                )}
              </tr>

              {groups.length > 1 && (
                <TotalsRow
                  label={`รวม ${group.code}`}
                  totals={group.subtotal}
                  showProfit={showProfit}
                  variant="subtotal"
                />
              )}
            </tbody>
          ))}

          <tfoot>
            <TotalsRow label="รวมทั้งหมด (Grand Total)" totals={grandTotal} showProfit={showProfit} variant="grand" />
          </tfoot>
        </table>
      </div>
    </section>
  );
}
