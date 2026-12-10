import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarDays, Sprout } from "lucide-react";
import { canSeeProfit, requireSession } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard";
import { formatThaiDate } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { Card } from "@/components/ui/card";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { PlantCards } from "@/components/dashboard/plant-cards";
import { CostCategoryChartLazy as CostCategoryChart } from "@/components/dashboard/cost-category-chart-lazy";
import { SubPlotChart } from "@/components/dashboard/sub-plot-chart";
import { SubPlotTable } from "@/components/dashboard/sub-plot-table";
import { ProductBreakdown } from "@/components/dashboard/product-breakdown";
import { TonCostBreakdown } from "@/components/dashboard/ton-cost-breakdown";

export const metadata: Metadata = { title: "ภาพรวม & ต้นทุน" };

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
        <p className="mt-2 text-sm text-slate-500">
          ผู้บริหารสามารถเพิ่ม Plant และแปลงย่อยได้จาก Supabase (ตาราง plants และ sub_plots)
          หรือรันไฟล์ supabase/seed.sql เพื่อทดลองใช้งานด้วยข้อมูลตัวอย่าง
        </p>
      </div>
    );
  }

  const data = await loadDashboard({ plants, selectedPlant, showProfit });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ภาพรวม & ต้นทุน</h1>
          <p className="mt-1 text-sm text-slate-500">{data.scopeName}</p>
        </div>
        <p className="inline-flex items-center gap-1.5 text-sm text-slate-500">
          <CalendarDays className="size-4" aria-hidden />
          ข้อมูล ณ {formatThaiDate(new Date())}
        </p>
      </div>

      <KpiCards kpi={data.kpi} showProfit={data.showProfit} plantCode={selectedPlant?.code ?? null} />

      <PlantCards plants={data.plants} selectedCode={data.selectedPlantCode} showProfit={data.showProfit} />

      <div className="grid gap-6 lg:grid-cols-5">
        <Card
          className="lg:col-span-2"
          title="ต้นทุนแยกตามหมวด"
          description="รวมค่าใช้จ่ายแปลงย่อยและส่วนกลาง Plant"
        >
          <CostCategoryChart data={data.categories} />
        </Card>
        <Card
          className="lg:col-span-3"
          title="ผลงานรายแปลงย่อย"
          description="ตันส่งมอบเทียบเป้า รายได้ และต้นทุนของแต่ละแปลง"
        >
          <SubPlotChart data={data.subPlotChart} />
        </Card>
      </div>

      <Card title="ส่งมอบแยกตามสินค้า" description="น้ำหนักและยอดขายของหญ้าสดสับ หญ้าแห้ง และหญ้าหมัก">
        <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
          <ProductBreakdown plantId={selectedPlant?.id ?? null} plantCode={selectedPlant?.code ?? null} />
        </Suspense>
      </Card>

      <Card
        title="ต้นทุนต่อตันตามวันที่ส่ง"
        description="ค่าตัด · ค่าแทรคเตอร์ · ค่าขนส่งรถ 18 ล้อ หารด้วยตันที่ส่งลูกค้าในวันเดียวกัน"
      >
        <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
          <TonCostBreakdown plantId={selectedPlant?.id ?? null} />
        </Suspense>
      </Card>

      <SubPlotTable groups={data.groups} grandTotal={data.grandTotal} showProfit={data.showProfit} />
    </div>
  );
}
