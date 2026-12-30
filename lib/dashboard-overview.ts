/**
 * Step 25 — simple executive overview.
 *
 * Progress per activity stage is measured in ไร่: each sub-plot contributes
 * (stage % ÷ 100) × its area, so a 50-rai plot at 40% = 20 rai done.
 * Summed over all plots, that gives "how many rai of the whole area have
 * finished each stage".
 */
import { AREA_STAGES } from "@/lib/constants";
import { plotGroupOf } from "@/lib/plot-links";

export interface StageRowInput {
  sub_plot_id: string;
  plant_id: string;
  stage_index: number;
  actual_percent: number | string | null;
  plan_percent: number | string | null;
}

export interface PlotInput {
  sub_plot_id: string;
  plant_id: string;
  name: string;
  area_rai: number | string | null;
  total_cost?: number | string | null;
  actual_revenue?: number | string | null;
  delivered_tons?: number | string | null;
}

export interface StageOverview {
  index: number;
  name: string;
  totalRai: number;
  doneRai: number;
  planRai: number;
  donePercent: number;
  planPercent: number;
  /** Plots at 100% for this stage */
  plotsDone: number;
  /** Plots with some (but not full) progress */
  plotsStarted: number;
  plotCount: number;
}

export interface PlotGroupOverview {
  key: string;
  label: string;
  /** link to /plots/group/... or /plots/<id> */
  href: string;
  plotCount: number;
  areaRai: number;
  progress: number;
  stages: number[];
  totalCost: number;
  actualRevenue: number;
  deliveredTons: number;
}

const n = (v: unknown): number => {
  const num = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(num) ? num : 0;
};

function stageMap(stageRows: StageRowInput[]) {
  const map = new Map<string, { actual: number[]; plan: number[] }>();
  for (const r of stageRows) {
    const idx = n(r.stage_index);
    if (idx < 0 || idx >= AREA_STAGES.length) continue;
    let entry = map.get(r.sub_plot_id);
    if (!entry) {
      entry = { actual: AREA_STAGES.map(() => 0), plan: AREA_STAGES.map(() => 0) };
      map.set(r.sub_plot_id, entry);
    }
    entry.actual[idx] = Math.min(100, n(r.actual_percent));
    entry.plan[idx] = Math.min(100, n(r.plan_percent));
  }
  return map;
}

export function buildStageOverview(plots: PlotInput[], stageRows: StageRowInput[]): StageOverview[] {
  const map = stageMap(stageRows);
  const totalRai = plots.reduce((acc, p) => acc + n(p.area_rai), 0);
  return AREA_STAGES.map((name, index) => {
    let doneRai = 0;
    let planRai = 0;
    let plotsDone = 0;
    let plotsStarted = 0;
    for (const p of plots) {
      const area = n(p.area_rai);
      const s = map.get(p.sub_plot_id);
      const actual = s?.actual[index] ?? 0;
      const plan = s?.plan[index] ?? 0;
      doneRai += (actual / 100) * area;
      planRai += (plan / 100) * area;
      if (actual >= 100) plotsDone += 1;
      else if (actual > 0) plotsStarted += 1;
    }
    return {
      index,
      name,
      totalRai,
      doneRai,
      planRai,
      donePercent: totalRai > 0 ? (doneRai / totalRai) * 100 : 0,
      planPercent: totalRai > 0 ? (planRai / totalRai) * 100 : 0,
      plotsDone,
      plotsStarted,
      plotCount: plots.length,
    };
  });
}

/** Overall % = average of the 5 stages, weighted by area (same as the old KPI). */
export function overallPercent(stages: StageOverview[]): number {
  if (!stages.length) return 0;
  return stages.reduce((acc, s) => acc + s.donePercent, 0) / stages.length;
}

/** Main plots (A1 = A1-1, A1-2 …). Plots without a group pattern stay on their own. */
export function buildPlotGroups(plantId: string, plots: PlotInput[], stageRows: StageRowInput[]): PlotGroupOverview[] {
  const buckets = new Map<string, { label: string; href: string; plots: PlotInput[] }>();
  for (const p of plots.filter((x) => x.plant_id === plantId)) {
    const g = plotGroupOf(p.name);
    const key = g ?? `plot:${p.sub_plot_id}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        label: g ?? p.name,
        href: g ? `/plots/group/${plantId}/${encodeURIComponent(g)}` : `/plots/${p.sub_plot_id}`,
        plots: [],
      });
    }
    buckets.get(key)!.plots.push(p);
  }
  return [...buckets.entries()]
    .map(([key, b]) => {
      const stages = buildStageOverview(b.plots, stageRows);
      return {
        key,
        label: b.label,
        href: b.href,
        plotCount: b.plots.length,
        areaRai: b.plots.reduce((acc, p) => acc + n(p.area_rai), 0),
        progress: overallPercent(stages),
        stages: stages.map((s) => s.donePercent),
        totalCost: b.plots.reduce((acc, p) => acc + n(p.total_cost), 0),
        actualRevenue: b.plots.reduce((acc, p) => acc + n(p.actual_revenue), 0),
        deliveredTons: b.plots.reduce((acc, p) => acc + n(p.delivered_tons), 0),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true }));
}
