"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { PLOT_STATUS, openRing, plotStatus } from "@/lib/geo";
import { plotHref } from "@/lib/plot-links";
import type { NeighbourPlot } from "@/lib/plot-detail";

const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_ATTRIBUTION = "ภาพ © Esri, Maxar, Earthstar Geographics";

export interface PlotMiniMapProps {
  /** every drawn sub-plot of the plant */
  plots: NeighbourPlot[];
  /** sub-plots this page is about (highlighted, map zooms to them) */
  focusIds: string[];
  today: string;
}

/** Small satellite map: the plot(s) of this page highlighted, other plots dimmed and clickable. */
export default function PlotMiniMap({ plots, focusIds, today }: PlotMiniMapProps) {
  const divRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!divRef.current) return;
    const focus = new Set(focusIds);
    const map = L.map(divRef.current, { zoomControl: true, maxZoom: 20, scrollWheelZoom: false, tapTolerance: 20 });
    L.tileLayer(ESRI_IMAGERY, { maxNativeZoom: 18, maxZoom: 20, attribution: ESRI_ATTRIBUTION }).addTo(map);
    L.control.scale({ metric: true, imperial: false, position: "bottomright" }).addTo(map);

    const focused = L.featureGroup().addTo(map);
    const others = L.featureGroup().addTo(map);
    for (const p of plots) {
      const ring = openRing(p.boundary).map(([lng, lat]) => L.latLng(lat, lng));
      if (ring.length < 3) continue;
      const isFocus = focus.has(p.id);
      const { color } = PLOT_STATUS[plotStatus(p.plantingDate, p.lastCutDate, today).status];
      const poly = L.polygon(ring, {
        color: isFocus ? "#22d3ee" : "#ffffff",
        weight: isFocus ? 3 : 1,
        opacity: isFocus ? 1 : 0.7,
        fillColor: color,
        fillOpacity: isFocus ? 0.4 : 0.08,
      });
      poly.bindTooltip(p.name, {
        permanent: isFocus,
        direction: "center",
        className: isFocus ? "gcb-mini-label gcb-mini-label-on" : "gcb-mini-label",
      });
      if (!isFocus) poly.on("click", () => router.push(plotHref(p.id)));
      poly.addTo(isFocus ? focused : others);
    }

    const bounds = focused.getLayers().length ? focused.getBounds() : others.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18 });
    else map.setView([14.85, 100.75], 10);

    return () => {
      map.remove();
    };
  }, [plots, focusIds, today, router]);

  return (
    <>
      <div ref={divRef} style={{ height: "100%", width: "100%", minHeight: 280 }} />
      <style>{`
.gcb-mini-label { background: rgba(15,23,42,.6); border: 0; box-shadow: none; color: #fff; font-size: 11px; font-weight: 600; padding: 1px 5px; border-radius: 4px; }
.gcb-mini-label::before { display: none; }
.gcb-mini-label-on { background: rgba(8,145,178,.9); font-size: 12px; }
`}</style>
    </>
  );
}
