/** Step 24: one expense split over several sub-plots, by % or by estimated tons */
export type SplitMode = "percent" | "tons";

export interface SplitPlot {
  sub_plot_id: string;
  percent: number | null;
  tons: number | null;
  /** fraction of the bill, all plots sum to 1 */
  share: number;
}

export interface PlotSplit {
  mode: SplitMode;
  plots: SplitPlot[];
}

/** Parses expenses.plot_split; null unless it covers at least 2 plots. */
export function parsePlotSplit(raw: unknown): PlotSplit | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { mode?: unknown; plots?: unknown };
  if ((r.mode !== "percent" && r.mode !== "tons") || !Array.isArray(r.plots) || r.plots.length < 2) return null;
  const plots: SplitPlot[] = [];
  for (const p of r.plots) {
    if (!p || typeof p !== "object") continue;
    const x = p as Record<string, unknown>;
    if (typeof x.sub_plot_id !== "string") continue;
    const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
    plots.push({ sub_plot_id: x.sub_plot_id, percent: n(x.percent), tons: n(x.tons), share: Number(x.share) || 0 });
  }
  return plots.length >= 2 ? { mode: r.mode, plots } : null;
}

/** Computes each plot's share; returns an error text when the input is not usable. */
export function computeShares(mode: SplitMode, rows: { sub_plot_id: string; value: number }[]): PlotSplit | string {
  if (rows.length < 2) return "เลือกอย่างน้อย 2 แปลง";
  if (rows.some((r) => !r.sub_plot_id)) return "กรุณาเลือกแปลงให้ครบทุกแถว";
  if (new Set(rows.map((r) => r.sub_plot_id)).size !== rows.length) return "เลือกแปลงซ้ำกัน";
  if (rows.some((r) => !Number.isFinite(r.value) || r.value <= 0)) return mode === "percent" ? "ใส่ % ของแต่ละแปลง (มากกว่า 0)" : "ใส่ตันโดยประมาณของแต่ละแปลง (มากกว่า 0)";
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (mode === "percent" && Math.abs(total - 100) > 0.01) return `% ของทุกแปลงรวมกันต้องได้ 100% (ตอนนี้ ${Math.round(total * 100) / 100}%)`;
  return {
    mode,
    plots: rows.map((r) => ({
      sub_plot_id: r.sub_plot_id,
      percent: mode === "percent" ? Math.round(r.value * 100) / 100 : null,
      tons: mode === "tons" ? Math.round(r.value * 1000) / 1000 : null,
      share: Math.round((r.value / total) * 1_000_000) / 1_000_000,
    })),
  };
}

/** Plot with the biggest share (stored in expenses.sub_plot_id) */
export function mainPlotOf(split: PlotSplit): string {
  return [...split.plots].sort((a, b) => b.share - a.share)[0].sub_plot_id;
}
