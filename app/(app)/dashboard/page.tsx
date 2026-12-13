import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronDown, Sprout } from "lucide-react";
import { canSeeProfit, requireSession } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard";
import { loadTrends } from "@/lib/dashboard-trends";
import { buildFollowUps } from "@/lib/follow-ups";
import { loadCropTasks } from "@/lib/crop-tasks";
import { formatThaiDate, todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { loadMonthCompare } from "@/lib/sales-targets";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { DashboardHero } from "@/components/dashboard/hero";
import { OverviewTop } from "@/components/dashboard/overview-top";
import { StageProgressChart } from "@/components/dashboard/stage-progress-chart";
import { AreaPhotoCards } from "@/components/dashboard/area-photo-cards";
import { FollowUps } from "@/components/dashboard/follow-ups";
import { ProductBreakdown } from "@/components/dashboard/product-breakdown";
import { TonCostBreakdown } from "@/components/dashboard/ton-cost-breakdown";

export const metadata: Metadata = { title: "ภาพรวม" };

/**
 * Step 25 / 25b / 25c — executive overview: money on top, charts, one progress
 * chart over all plots, then one card per พื้นที่ and a follow-up list.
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

  const today = todayInBangkok();
  const plantId = selectedPlant?.id ?? null;
  const supabase = await createClient();
  const [data, compare, trends, crop] = await Promise.all([
    loadDashboard({ plants, selectedPlant, showProfit }),
    loadMonthCompare(supabase, today, plantId),
    loadTrends(supabase, today, plantId),
    loadCropTasks(supabase, { today, plantId }).catch(() => null),
  ]);
  // Step 34: crop-task calendar follow-ups (assigned work that is late and not reported)
  const lateAssigned = (crop?.tasks ?? []).filter((t) => t.assignment && t.status === "overdue");
  const carried = (crop?.tasks ?? []).filter((t) => t.report?.result === "moved" && t.status !== "done");
  const areaCards = selectedPlant ? data.plants.filter((p) => p.code === selectedPlant.code) : data.plants;
  const q = selectedPlant ? `?plant=${encodeURIComponent(selectedPlant.code)}` : "";
  const followUps = buildFollowUps({
    today,
    stages: data.stageOverview,
    month: compare,
    months: trends.months,
    pendingPo: trends.pendingPo,
    canPlan: session.profile.role !== "staff",
    q,
  });
  if (lateAssigned.length)
    followUps.unshift({
      icon: "sprout",
      text: `งานที่มอบหมายเลยกำหนดยังไม่รายงาน ${lateAssigned.length} งาน (${[...new Set(lateAssigned.map((t) => t.template.name))].slice(0, 2).join(", ")})`,
      level: "urgent",
      href: `/tasks${q}`,
    });
  if (carried.length)
    followUps.unshift({
      icon: "sprout",
      text: `งานที่ยกไปจากรายงานผล ${carried.length} แปลง ยังไม่ได้ทำ`,
      level: "important",
      href: `/report/tasks?date=${carried.map((t) => t.report!.date).sort().reverse()[0]}`,
    });

  return (
    <div className="space-y-5">
      <DashboardHero title="ภาพรวม" scope={data.scopeName} dateText={formatThaiDate(new Date())} />

      <OverviewTop data={data} months={trends.months} compare={compare} plantCode={selectedPlant?.code ?? null} />

      <Card
        title="ความคืบหน้ารวมทุกกิจกรรม"
        description="คิดจากพื้นที่ทุกแปลงรวมกัน (ไร่ที่ทำเสร็จ ÷ ไร่ทั้งหมด) แยกตาม 5 ขั้นตอน"
      >
        <StageProgressChart stages={data.stageOverview} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <AreaPhotoCards plants={areaCards} />
        <FollowUps items={followUps} />
      </div>

      <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 font-semibold text-slate-900">
          ข้อมูลเพิ่มเติม: ยอดขายแยกสินค้า (สะสม) · ต้นทุนต่อตันตามวันที่ส่ง
          <ChevronDown className="size-4 text-slate-400 transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-6 border-t border-slate-100 p-5">
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
            <ProductBreakdown plantId={plantId} plantCode={selectedPlant?.code ?? null} />
          </Suspense>
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />}>
            <TonCostBreakdown plantId={plantId} />
          </Suspense>
        </div>
      </details>
    </div>
  );
}
