import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Map } from "lucide-react";
import { canSeeProfit, requireSession } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard";
import { buildPlotGroups } from "@/lib/dashboard-overview";
import { formatNumber, todayInBangkok } from "@/lib/format";
import { loadMonthCompare } from "@/lib/sales-targets";
import { MonthTargetCompare } from "@/components/dashboard/month-target-compare";
import { createClient } from "@/lib/supabase/server";
import { getPlants } from "@/lib/plants";
import { Card } from "@/components/ui/card";
import { FinanceOverview } from "@/components/dashboard/finance-overview";
import { StageProgressChart } from "@/components/dashboard/stage-progress-chart";
import { PlotGroupGrid } from "@/components/dashboard/plot-group-grid";
import { SubPlotTable } from "@/components/dashboard/sub-plot-table";
import { ProductBreakdown } from "@/components/dashboard/product-breakdown";
import { TonCostBreakdown } from "@/components/dashboard/ton-cost-breakdown";

type Params = Promise<{ code: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { code } = await params;
  return { title: `ภาพรวมพื้นที่ ${decodeURIComponent(code)}` };
}

/** Step 25 — drill-down of one พื้นที่ (Plant) for executives. */
export default async function AreaDetailPage({ params }: { params: Params }) {
  const [{ code }, session, plants] = await Promise.all([params, requireSession(), getPlants()]);
  const plant = plants.find((p) => p.code === decodeURIComponent(code));
  if (!plant) notFound();

  const showProfit = canSeeProfit(session.profile);
  const [data, monthCompare] = await Promise.all([
    loadDashboard({ plants, selectedPlant: plant, showProfit }),
    createClient().then((sb) => loadMonthCompare(sb, todayInBangkok(), plant.id)),
  ]);
  const card = data.plants.find((p) => p.plantId === plant.id);
  const groups = buildPlotGroups(plant.id, data.subPlotRows, data.stageRows);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-emerald-700 hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> ภาพรวมทุกพื้นที่
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{plant.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatNumber(card?.areaRai ?? 0)} ไร่ · {card?.subPlotCount ?? 0} แปลงย่อย
            {plant.location ? ` · ${plant.location}` : ""}
          </p>
        </div>
        <Link
          href={`/map?plant=${encodeURIComponent(plant.code)}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-emerald-300"
        >
          <Map className="size-4" aria-hidden /> ดูบนแผนที่
        </Link>
      </div>

      <FinanceOverview kpi={data.kpi} categories={data.categories} showProfit={data.showProfit} plantCode={plant.code} monthTarget={monthCompare.hasTargets ? { target: monthCompare.total.targetAmount, actual: monthCompare.total.actualAmount } : null} />

      <MonthTargetCompare data={monthCompare} canOpenPlan={session.profile.role !== "staff"} />

      <Card title="ความคืบหน้าทุกกิจกรรมของพื้นที่นี้" description="ไร่ที่ทำเสร็จ ÷ ไร่ทั้งหมดของพื้นที่">
        <StageProgressChart stages={data.stageOverview} />
      </Card>

      <Card title="แปลงหลัก" description="คลิกแปลงเพื่อดูกิจกรรม การส่งมอบ ค่าใช้จ่าย และแผนที่ของแปลงนั้น">
        <PlotGroupGrid groups={groups} showProfit={data.showProfit} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="ส่งมอบแยกตามสินค้า">
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
            <ProductBreakdown plantId={plant.id} plantCode={plant.code} />
          </Suspense>
        </Card>
        <Card title="ต้นทุนต่อตันตามวันที่ส่ง">
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
            <TonCostBreakdown plantId={plant.id} />
          </Suspense>
        </Card>
      </div>

      <SubPlotTable groups={data.groups} grandTotal={data.grandTotal} showProfit={data.showProfit} />
    </div>
  );
}
