"use client";

import dynamic from "next/dynamic";

/**
 * The chart library (Recharts) is large. Loading it separately lets the dashboard
 * numbers appear and respond first, with the chart filling in a moment later.
 */
export const CostCategoryChartLazy = dynamic(
  () => import("@/components/dashboard/cost-category-chart").then((m) => m.CostCategoryChart),
  {
    ssr: false,
    loading: () => <div className="h-72 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />,
  },
);
