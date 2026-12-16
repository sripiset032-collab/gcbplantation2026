import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronDown, Sprout } from "lucide-react";
import { canSeeProfit, requireSeeAll } from "@/lib/auth";
import { loadExecutive, periodQuery, resolvePeriod } from "@/lib/executive";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { ExecBoard, ValidationChip } from "@/components/executive/exec-board";
import { ExecControls } from "@/components/executive/exec-controls";
import { ExecHeader } from "@/components/executive/exec-header";
import { ProductBreakdown } from "@/components/dashboard/product-breakdown";
import { TonCostBreakdown } from "@/components/dashboard/ton-cost-breakdown";

export const metadata: Metadata = { title: "ภาพรวม" };

type SP = { plant?: string | string[]; period?: string; date?: string; from?: string; to?: string };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Step 47 — Executive Performance Dashboard (infographic layout).
 * Same data + filters as /reports/daily-executive (lib/executive.ts).
 * Action Required / Follow-up sections are intentionally not shown here.
 */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [sp, session, plants] = await Promise.all([searchParams, requireSeeAll(), getPlants()]);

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
  const selectedPlant = resolvePlant(plants, sp.plant);
  const period = resolvePeriod({ period: sp.period, date: one(sp.date), from: one(sp.from), to: one(sp.to) }, today);
  const supabase = await createClient();
  const data = await loadExecutive(supabase, { plants, selectedPlant, showProfit: canSeeProfit(session.profile), period, today });
  const query = periodQuery(period, selectedPlant?.code ?? null);
  const plantQ = selectedPlant ? `?plant=${encodeURIComponent(selectedPlant.code)}` : "";

  return (
    <div className="exec-dashboard space-y-4" data-wide-page>
      <ExecHeader data={data} subtitle="Executive Performance Dashboard">
        <ExecControls
          plants={plants.map((p) => ({ code: p.code, label: p.source || p.name }))}
          plantCode={selectedPlant?.code ?? null}
          mode={period.mode}
          date={period.date}
          from={period.from}
          to={period.to}
          today={today}
          query={query}
          basePath="/dashboard"
        />
      </ExecHeader>

      <div className="flex justify-end">
        <ValidationChip data={data} />
      </div>

      <ExecBoard data={data} expensesHref={`/expenses${plantQ}`} />

      <details className="group rounded-2xl border border-[#DCE5E1] bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-sm font-semibold text-[#172B36]">
          ข้อมูลเพิ่มเติม: ยอดขายแยกสินค้า (สะสม) · ต้นทุนต่อตันตามวันที่ส่ง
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
