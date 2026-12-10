import { Banknote, Scale } from "lucide-react";
import type { DashboardData } from "@/lib/dashboard";
import type { MonthPoint } from "@/lib/dashboard-trends";
import type { MonthCompare } from "@/lib/sales-targets";
import { formatBaht, formatBahtCompact, formatNumber, formatTonNumber } from "@/lib/format";
import { KpiStrip } from "@/components/dashboard/kpi-strip";
import { CostCategoryPanel, DeliveryDonut, ProductBars, TrendPanel } from "@/components/dashboard/overview-charts";

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

/** Step 25c — money + charts block shared by /dashboard and /dashboard/area/[code]. */
export function OverviewTop({
  data,
  months,
  compare,
  plantCode,
}: {
  data: DashboardData;
  months: MonthPoint[];
  compare: MonthCompare;
  plantCode: string | null;
}) {
  const q = plantCode ? `?plant=${encodeURIComponent(plantCode)}` : "";
  const monthName = `${MONTHS[Number(compare.month.slice(5, 7)) - 1]} ${Number(compare.month.slice(0, 4)) + 543}`;
  const t = compare.total;
  const hasMonthTons = t.targetTons > 0;
  return (
    <>
      <KpiStrip
        kpi={data.kpi}
        months={months}
        showProfit={data.showProfit}
        plantCode={plantCode}
        monthTarget={compare.hasTargets ? { target: t.targetAmount, actual: t.actualAmount } : null}
        monthTons={hasMonthTons ? { target: t.targetTons, actual: t.actualTons } : null}
      />

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[1.15fr_1.2fr_1fr]">
        <CostCategoryPanel categories={data.categories} total={data.kpi.totalCost} href={`/expenses${q}`} />
        <TrendPanel months={months} />
        <div className="lg:col-span-2 2xl:col-span-1">
          <DeliveryDonut
            target={hasMonthTons ? t.targetTons : data.kpi.targetTons}
            delivered={hasMonthTons ? t.actualTons : data.kpi.deliveredTons}
            caption={hasMonthTons ? `เดือน${monthName} (เป้าจากแผนเป้ารายเดือน)` : "สะสมทั้งหมด (เป้าจากแปลงย่อย) · ตั้งเป้ารายเดือนได้ที่เมนูแผนเป้า"}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ProductBars
          title={`จำนวนตันเทียบแผน ราย Product · ${monthName}`}
          icon={Scale}
          data={compare}
          pick={(r) => ({ actual: r.actualTons, plan: r.targetTons })}
          fmt={(v) => `${formatTonNumber(v)} ตัน`}
          compactFmt={(v) => formatNumber(v)}
        />
        <ProductBars
          title={`รายได้เทียบแผน ราย Product · ${monthName}`}
          icon={Banknote}
          data={compare}
          pick={(r) => ({ actual: r.actualAmount, plan: r.targetAmount })}
          fmt={formatBaht}
          compactFmt={formatBahtCompact}
          footer={
            <ul className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs">
              <li className="text-slate-500">ราคาขายเฉลี่ย บาท/ตัน:</li>
              {compare.rows.map((r) => (
                <li key={r.product} className="rounded-full bg-slate-50 px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                  {r.product} <b className="tabular-nums">{r.avgPrice === null ? "—" : formatBaht(r.avgPrice)}</b>
                  {r.targetPrice !== null && <span className="text-slate-400"> (แผน {formatBaht(r.targetPrice)})</span>}
                </li>
              ))}
              {compare.rows.length === 0 && <li className="text-slate-400">ยังไม่มีการขายเดือนนี้</li>}
            </ul>
          }
        />
      </div>
    </>
  );
}
