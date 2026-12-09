"use client";

import dynamic from "next/dynamic";
import type { MapWorkspaceProps } from "@/components/map/types";

// Leaflet (~40 KB) and its CSS are only downloaded when this page is opened;
// every other page of the app stays exactly as fast as before.
const MapWorkspace = dynamic(() => import("@/components/map/map-workspace"), {
  ssr: false,
  loading: () => (
    <div className="space-y-4" aria-busy="true">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
      <div className="flex h-[60dvh] min-h-[420px] items-center justify-center rounded-2xl bg-slate-200/70 text-sm text-slate-500">
        กำลังโหลดแผนที่…
      </div>
    </div>
  ),
});

export function MapLoader(props: MapWorkspaceProps) {
  return <MapWorkspace {...props} />;
}
