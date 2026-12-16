"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PLOT_STATUS, openRing, plotStatus } from "@/lib/geo";
import { plotHref } from "@/lib/plot-links";
import type { NeighbourPlot, PlotWorkArea } from "@/lib/plot-detail";
import { formatThaiShortDate } from "@/lib/format";
import { WORK_TYPES, WORK_TYPE_ORDER } from "@/lib/work-areas";

const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_ATTRIBUTION = "ภาพ © Esri, Maxar, Earthstar Geographics";

export interface PlotMiniMapProps {
  /** every drawn sub-plot of the plant */
  plots: NeighbourPlot[];
  /** sub-plots this page is about (highlighted, map zooms to them) */
  focusIds: string[];
  today: string;
  /** step 48d: drawn areas of every activity, coloured by type */
  workAreas?: PlotWorkArea[];
}

/** Small satellite map: the plot(s) of this page highlighted, other plots dimmed and clickable. */
export default function PlotMiniMap({ plots, focusIds, today, workAreas = [] }: PlotMiniMapProps) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const workLayerRef = useRef<L.LayerGroup | null>(null);
  const router = useRouter();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showDates, setShowDates] = useState(true);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workAreas) m.set(w.type, (m.get(w.type) ?? 0) + 1);
    return WORK_TYPE_ORDER.filter((t) => m.has(t)).map((t) => ({ type: t, n: m.get(t)! }));
  }, [workAreas]);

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

    workLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const bounds = focused.getLayers().length ? focused.getBounds() : others.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18 });
    else map.setView([14.85, 100.75], 10);

    return () => {
      map.remove();
      mapRef.current = null;
      workLayerRef.current = null;
    };
  }, [plots, focusIds, today, router]);

  // Drawn work areas: oldest first so the newest sits on top; one colour per activity type.
  useEffect(() => {
    const layer = workLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const w of [...workAreas].reverse()) {
      if (hidden.has(w.type)) continue;
      const color = WORK_TYPES[w.type]?.color ?? "#64748B";
      const date = w.date ? formatThaiShortDate(w.date) : "ไม่มีวันที่";
      for (const c of w.circles) {
        const style = { color: "#ffffff", weight: 1.5, fillColor: color, fillOpacity: 0.45 };
        const shape = c.pts
          ? L.polygon(c.pts.map(([lng, lat]) => [lat, lng] as L.LatLngTuple), style)
          : L.circle([c.lat, c.lng], { ...style, radius: c.r });
        shape.bindPopup(`<b>${date}</b><br>${WORK_TYPES[w.type]?.label ?? ""} · ${w.task.replace(/</g, "&lt;")}`);
        if (showDates) shape.bindTooltip(date, { permanent: true, direction: "center", className: "gcb-mini-label gcb-mini-date" });
        shape.addTo(layer);
      }
    }
  }, [workAreas, hidden, showDates, plots]);

  return (
    <>
      <div ref={divRef} style={{ height: "100%", width: "100%", minHeight: 280 }} />
      {counts.length > 0 && (
        <div className="absolute bottom-7 left-2 z-[1000] flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-1 rounded-lg bg-white/95 p-1.5 text-[11px] shadow">
          <span className="px-1 font-medium text-slate-700">พื้นที่ที่ทำ:</span>
          {counts.map(({ type, n }) => {
            const off = hidden.has(type);
            return (
              <button
                key={type}
                type="button"
                aria-pressed={!off}
                onClick={() =>
                  setHidden((h) => {
                    const x = new Set(h);
                    if (x.has(type)) x.delete(type);
                    else x.add(type);
                    return x;
                  })
                }
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${off ? "text-slate-400 line-through" : "text-slate-700 hover:bg-slate-100"}`}
              >
                <span className="size-2.5 rounded-sm" style={{ backgroundColor: off ? "#cbd5e1" : WORK_TYPES[type]?.color }} />
                {WORK_TYPES[type]?.label} ({n})
              </button>
            );
          })}
          <label className="ml-1 inline-flex items-center gap-1 text-slate-600">
            <input type="checkbox" checked={showDates} onChange={(e) => setShowDates(e.target.checked)} className="size-3.5 accent-emerald-700" />
            วันที่
          </label>
        </div>
      )}
      <style>{`
.gcb-mini-label { background: rgba(15,23,42,.6); border: 0; box-shadow: none; color: #fff; font-size: 11px; font-weight: 600; padding: 1px 5px; border-radius: 4px; }
.gcb-mini-label::before { display: none; }
.gcb-mini-label-on { background: rgba(8,145,178,.9); font-size: 12px; }
.gcb-mini-date { font-size: 10px; font-weight: 500; padding: 0 3px; }
`}</style>
    </>
  );
}
