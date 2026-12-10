import { createClient } from "@/lib/supabase/server";
import { loadExpenseCategories } from "@/lib/expense-categories";
import { buildStageOverview, overallPercent, type StageOverview, type StageRowInput } from "@/lib/dashboard-overview";
import type {
  ExpenseByCategoryRow,
  Plant,
  PlantSummaryRow,
  SubPlotSummaryRow,
} from "@/lib/types";

export interface Totals {
  areaRai: number;
  deliveredTons: number;
  targetTons: number;
  totalCost: number;
  targetRevenue: number;
  actualRevenue: number;
  /** null when the viewer may not see profit */
  netProfit: number | null;
}

export interface KpiData {
  actualRevenue: number;
  targetRevenue: number;
  subPlotCost: number;
  overheadCost: number;
  totalCost: number;
  totalBudget: number;
  deliveredTons: number;
  targetTons: number;
  avgActualPercent: number;
  avgPlanPercent: number;
  /** Owner only (null otherwise) */
  netProfit: number | null;
  profitMargin: number | null;
  costPerTon: number | null;
}

export interface PlantCardData {
  plantId: string;
  code: string;
  name: string;
  location: string | null;
  managerName: string | null;
  subPlotCount: number;
  areaRai: number;
  actualRevenue: number;
  targetRevenue: number;
  totalCost: number;
  overheadCost: number;
  deliveredTons: number;
  targetTons: number;
  avgActualPercent: number;
  avgPlanPercent: number;
  netProfit: number | null;
  /** Step 25: rai done per activity stage in this plant */
  stages: StageOverview[];
  overallPercent: number;
}

export interface CategoryDatum {
  category: string;
  amount: number;
  subPlotAmount: number;
  overheadAmount: number;
  share: number;
}

export interface SubPlotChartDatum {
  key: string;
  label: string;
  /** Source / plant the sub-plot belongs to, e.g. "ห้วยแร่" */
  group: string;
  areaRai: number;
  cropType: string;
  actualRevenue: number;
  targetRevenue: number;
  totalCost: number;
  deliveredTons: number;
  targetTons: number;
}

export interface SubPlotTableRow {
  subPlotId: string;
  name: string;
  cropType: string;
  areaRai: number;
  actualPercent: number;
  planPercent: number;
  variancePercent: number;
  varianceLabel: string;
  deliveredTons: number;
  targetTons: number;
  totalCost: number;
  budget: number;
  targetRevenue: number;
  actualRevenue: number;
  netProfit: number | null;
}

export interface PlantTableGroup {
  plantId: string;
  code: string;
  name: string;
  managerName: string | null;
  rows: SubPlotTableRow[];
  overheadCost: number;
  /** Overhead row profit = -overhead (owner only) */
  overheadProfit: number | null;
  subtotal: Totals;
}

export interface DashboardData {
  showProfit: boolean;
  scopeName: string;
  selectedPlantCode: string | null;
  kpi: KpiData;
  plants: PlantCardData[];
  categories: CategoryDatum[];
  subPlotChart: SubPlotChartDatum[];
  groups: PlantTableGroup[];
  grandTotal: Totals;
  /** Step 25: rai done per activity stage across every plot in scope */
  stageOverview: StageOverview[];
  /** Raw rows so the area page can roll up main plots */
  stageRows: StageRowInput[];
  subPlotRows: SubPlotSummaryRow[];
}

const n = (v: unknown): number => {
  const num = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(num) ? num : 0;
};

function sum<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((acc, item) => acc + pick(item), 0);
}

function areaWeighted(rows: SubPlotSummaryRow[], pick: (r: SubPlotSummaryRow) => number): number {
  const area = rows.reduce((acc, r) => acc + n(r.area_rai), 0);
  if (area <= 0) return average(rows.map(pick));
  return rows.reduce((acc, r) => acc + pick(r) * n(r.area_rai), 0) / area;
}

function average(values: number[]): number {
  return values.length ? sum(values, (v) => v) / values.length : 0;
}

export async function loadDashboard(options: {
  plants: Plant[];
  selectedPlant: Plant | null;
  showProfit: boolean;
}): Promise<DashboardData> {
  const { plants, selectedPlant, showProfit } = options;
  const supabase = await createClient();

  const [plantRes, subPlotRes, categoryRes, categoryList, stageRes] = await Promise.all([
    supabase.from("v_plant_summary").select("*").order("code"),
    supabase.from("v_sub_plot_summary").select("*").order("plant_code").order("name"),
    supabase.from("v_expense_by_category").select("*"),
    loadExpenseCategories(supabase),
    supabase
      .from("v_stage_progress")
      .select("sub_plot_id, plant_id, stage_index, actual_percent, plan_percent")
      .range(0, 9999),
  ]);

  const firstError = plantRes.error ?? subPlotRes.error ?? categoryRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลแดชบอร์ดไม่สำเร็จ: ${firstError.message}`);

  const plantRows = (plantRes.data ?? []) as PlantSummaryRow[];
  const subPlotRows = (subPlotRes.data ?? []) as SubPlotSummaryRow[];
  const categoryRows = (categoryRes.data ?? []) as ExpenseByCategoryRow[];
  // Stage progress is optional: if the view fails the page still loads (bars show 0)
  const stageRows = (stageRes.error ? [] : stageRes.data ?? []) as StageRowInput[];

  const profit = (revenue: number, cost: number) => (showProfit ? revenue - cost : null);

  // Plant cards always show every plant (clicking one filters the dashboard)
  const plantCards: PlantCardData[] = plantRows.map((p) => ({
    plantId: p.plant_id,
    code: p.code,
    name: p.name,
    location: p.location,
    managerName: p.manager_name,
    subPlotCount: n(p.sub_plot_count),
    areaRai: n(p.total_area_rai),
    actualRevenue: n(p.actual_revenue),
    targetRevenue: n(p.target_revenue),
    totalCost: n(p.total_cost),
    overheadCost: n(p.overhead_cost),
    deliveredTons: n(p.delivered_tons),
    targetTons: n(p.target_tons),
    avgActualPercent: n(p.avg_actual_percent),
    avgPlanPercent: n(p.avg_plan_percent),
    netProfit: profit(n(p.actual_revenue), n(p.total_cost)),
    stages: [],
    overallPercent: 0,
  }));
  for (const card of plantCards) {
    card.stages = buildStageOverview(
      subPlotRows.filter((s) => s.plant_id === card.plantId),
      stageRows,
    );
    card.overallPercent = overallPercent(card.stages);
  }

  const inScope = <T extends { plant_id: string }>(row: T) =>
    !selectedPlant || row.plant_id === selectedPlant.id;

  const scopedPlants = plantRows.filter(inScope);
  const scopedSubPlots = subPlotRows.filter(inScope);
  const scopedCategories = categoryRows.filter(inScope);

  // KPI
  const actualRevenue = sum(scopedPlants, (p) => n(p.actual_revenue));
  const subPlotCost = sum(scopedPlants, (p) => n(p.sub_plot_cost));
  const overheadCost = sum(scopedPlants, (p) => n(p.overhead_cost));
  const totalCost = subPlotCost + overheadCost;
  const deliveredTons = sum(scopedPlants, (p) => n(p.delivered_tons));

  const kpi: KpiData = {
    actualRevenue,
    targetRevenue: sum(scopedPlants, (p) => n(p.target_revenue)),
    subPlotCost,
    overheadCost,
    totalCost,
    totalBudget: sum(scopedPlants, (p) => n(p.total_budget)),
    deliveredTons,
    targetTons: sum(scopedPlants, (p) => n(p.target_tons)),
    // Step 20: weighted by area (ไร่) so big plots count more
    avgActualPercent: areaWeighted(scopedSubPlots, (s) => n(s.overall_actual_percent)),
    avgPlanPercent: areaWeighted(scopedSubPlots, (s) => n(s.overall_plan_percent)),
    netProfit: profit(actualRevenue, totalCost),
    profitMargin: showProfit && actualRevenue > 0 ? ((actualRevenue - totalCost) / actualRevenue) * 100 : null,
    costPerTon: showProfit && deliveredTons > 0 ? totalCost / deliveredTons : null,
  };

  // Cost by category — every active category (plus hidden ones that still have spend), sorted by amount
  const categoryNames = [
    ...categoryList.categories.filter((c) => c.active).map((c) => c.name),
    ...[...new Set(scopedCategories.map((c) => c.category))].filter(
      (name) => !categoryList.categories.some((c) => c.active && c.name === name),
    ),
  ];
  const categories: CategoryDatum[] = categoryNames.map((category) => {
    const rows = scopedCategories.filter((c) => c.category === category);
    const amount = sum(rows, (r) => n(r.total_amount));
    return {
      category,
      amount,
      subPlotAmount: sum(rows, (r) => n(r.sub_plot_amount)),
      overheadAmount: sum(rows, (r) => n(r.overhead_amount)),
      share: totalCost > 0 ? (amount / totalCost) * 100 : 0,
    };
  }).sort((a, b) => b.amount - a.amount);

  const subPlotChart: SubPlotChartDatum[] = scopedSubPlots.map((s) => ({
    key: s.sub_plot_id,
    label: s.name,
    group: plants.find((p) => p.id === s.plant_id)?.source || s.plant_name,
    areaRai: n(s.area_rai),
    cropType: s.crop_type,
    actualRevenue: n(s.actual_revenue),
    targetRevenue: n(s.target_revenue),
    totalCost: n(s.total_cost),
    deliveredTons: n(s.delivered_tons),
    targetTons: n(s.target_tons),
  }));

  // Table grouped by plant, with a common-overhead row per plant
  const groups: PlantTableGroup[] = scopedPlants.map((p) => {
    const rows: SubPlotTableRow[] = scopedSubPlots
      .filter((s) => s.plant_id === p.plant_id)
      .map((s) => ({
        subPlotId: s.sub_plot_id,
        name: s.name,
        cropType: s.crop_type,
        areaRai: n(s.area_rai),
        actualPercent: n(s.overall_actual_percent),
        planPercent: n(s.overall_plan_percent),
        variancePercent: n(s.variance_percent),
        varianceLabel: s.variance_label,
        deliveredTons: n(s.delivered_tons),
        targetTons: n(s.target_tons),
        totalCost: n(s.total_cost),
        budget: n(s.budget),
        targetRevenue: n(s.target_revenue),
        actualRevenue: n(s.actual_revenue),
        netProfit: profit(n(s.actual_revenue), n(s.total_cost)),
      }));

    const overhead = n(p.overhead_cost);
    const subtotalCost = sum(rows, (r) => r.totalCost) + overhead;
    const subtotalRevenue = sum(rows, (r) => r.actualRevenue);

    return {
      plantId: p.plant_id,
      code: p.code,
      name: p.name,
      managerName: p.manager_name,
      rows,
      overheadCost: overhead,
      overheadProfit: showProfit ? -overhead : null,
      subtotal: {
        areaRai: sum(rows, (r) => r.areaRai),
        deliveredTons: sum(rows, (r) => r.deliveredTons),
        targetTons: sum(rows, (r) => r.targetTons),
        totalCost: subtotalCost,
        targetRevenue: sum(rows, (r) => r.targetRevenue),
        actualRevenue: subtotalRevenue,
        netProfit: profit(subtotalRevenue, subtotalCost),
      },
    };
  });

  const grandTotal: Totals = {
    areaRai: sum(groups, (g) => g.subtotal.areaRai),
    deliveredTons: sum(groups, (g) => g.subtotal.deliveredTons),
    targetTons: sum(groups, (g) => g.subtotal.targetTons),
    totalCost: sum(groups, (g) => g.subtotal.totalCost),
    targetRevenue: sum(groups, (g) => g.subtotal.targetRevenue),
    actualRevenue: sum(groups, (g) => g.subtotal.actualRevenue),
    netProfit: null,
  };
  grandTotal.netProfit = profit(grandTotal.actualRevenue, grandTotal.totalCost);

  return {
    showProfit,
    scopeName: selectedPlant ? selectedPlant.name : "ทุก Plant (ภาพรวมทั้งหมด)",
    selectedPlantCode: selectedPlant?.code ?? null,
    kpi,
    plants: plantCards,
    categories,
    subPlotChart,
    groups,
    grandTotal,
    stageOverview: buildStageOverview(scopedSubPlots, stageRows),
    stageRows,
    subPlotRows: scopedSubPlots,
  };
}
