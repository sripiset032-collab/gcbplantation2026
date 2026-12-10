import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarDays, ChevronDown, Sprout } from "lucide-react";
import { canSeeProfit, requireSession } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard";
import { formatThaiDate, todayInBangkok } from "@/lib/format";
import { loadMonthCompare } from "@/lib/sales-targets";
import { MonthTargetCompare } from "@/components/dashboard/month-target-compare";
import { createClient } from "@/lib/supabase/server";
import { getPlants, resolvePlant } from "@/lib/plants";
import { Card } from "@/components/ui/card";
import { FinanceOverview } from "@/components/dashboard/finance-overview";
import { StageProgressChart } from "@/components/dashboard/stage-progress-chart";
import { AreaCards } from "@/components/dashboard/area-cards";
import { ProductBreakdown } from "@/components/dashboard/product-breakdown";
import { TonCostBreakdown } from "@/components/dashboard/ton-cost-breakdown";

export const metadata: Metadata = { title: "ภาพรวม" };

/**
 * Step 25 — simple executive overview:
 * 1) รายได้ / ต้นทุน / กำไร on top, 2) one chart of progress per activity stage
 * over the whole area (ไร่), 3) one card per พื้นที่ → click for plot detail.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([
    searchParams,
    requireSession(),
    getPlants(),
  ]);

  const selectedPlant = resolvePlant(plants, plantParam);
  const showProfit = canSeeProfit(session.profile);

  if (plants.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <Sprout className="mx-auto size-10 text-emerald-600" aria-hidden />
        <h1 className="mt-4 text-lg font-semibold text-slate-900">ยังไม่มีข้อมูล Plant</h1>
        <p className="mt-2 text-sm text-slate-500">เพิ่มพื้นที่ (Plant) และแปลงย่อยได้ที่เมนู Plant & แปลง</p>
      </div>
    );
  }

  const [data, monthCompare] = await Promise.all([
    loadDashboard({ plants, selectedPlant, showProfit }),
    createClient().then((sb) => loadMonthCompare(sb, todayInBangkok(), selectedPlant?.id ?? null)),
  ]);
  const areaCards = selectedPlant ? data.plants.filter((p) => p.code === selectedPlant.code) : data.plants;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ภาพรวม</h1>
          <p className="mt-1 text-sm text-slate-500">{data.scopeName}</p>
        </div>
        <p className="inline-flex items-center gap-1.5 text-sm text-slate-500">
          <CalendarDays className="size-4" aria-hidden />
          ข้อมูล ณ {formatThaiDate(new Date())}
        </p>
      </div>

      <FinanceOverview
        kpi={data.kpi}
        categories={data.categories}
        showProfit={data.showProfit}
        plantCode={selectedPlant?.code ?? null}
        monthTarget={monthCompare.hasTargets ? { target: monthCompare.total.targetAmount, actual: monthCompare.total.actualAmount } : null}
      />

      <MonthTargetCompare data={monthCompare} canOpenPlan={session.profile.role !== "staff"} />

      <Card
        title="ความคืบหน้ารวมทุกกิจกรรม"
        description="คิดจากพื้นที่ทุกแปลงรวมกัน (ไร่ที่ทำเสร็จ ÷ ไร่ทั้งหมด) แยกตาม 5 ขั้นตอน"
      >
        <StageProgressChart stages={data.stageOverview} />
      </Card>

      <section aria-labelledby="area-title" className="space-y-3">
        <h2 id="area-title" className="font-semibold text-slate-900">
          ความคืบหน้าแต่ละพื้นที่
          <span className="ml-2 text-sm font-normal text-slate-500">คลิกเพื่อดูรายละเอียดรายแปลง</span>
        </h2>
        <AreaCards plants={areaCards} showProfit={data.showProfit} />
      </section>

      <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 font-semibold text-slate-900">
          ข้อมูลเพิ่มเติม: ยอดขายแยกสินค้า · ต้นทุนต่อตันตามวันที่ส่ง
          <ChevronDown className="size-4 text-slate-400 transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-6 border-t border-slate-100 p-5">
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
            <ProductBreakdown plantId={selectedPlant?.id ?? null} plantCode={selectedPlant?.code ?? null} />
          </Suspense>
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
            <TonCostBreakdown plantId={selectedPlant?.id ?? null} />
          </Suspense>
        </div>
      </details>
    </div>
  );
}
