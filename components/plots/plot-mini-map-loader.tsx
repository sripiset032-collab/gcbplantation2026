"use client";

import dynamic from "next/dynamic";
import type { PlotMiniMapProps } from "@/components/plots/plot-mini-map";

// Leaflet only loads when a plot page is opened.
const PlotMiniMap = dynamic(() => import("@/components/plots/plot-mini-map"), {
  ssr: false,
  loading: () => (
    <div className="flex size-full min-h-[280px] items-center justify-center bg-slate-200/70 text-sm text-slate-500">
      กำลังโหลดแผนที่…
    </div>
  ),
});

export function PlotMiniMapLoader(props: PlotMiniMapProps) {
  return <PlotMiniMap {...props} />;
}
