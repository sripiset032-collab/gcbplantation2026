"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { openRing } from "@/lib/geo";
import { MOISTURE, moistureClass } from "@/lib/soil-moisture";
import type { MoisturePlot } from "@/components/map/moisture-view";

const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const NO_DATA = "#475569";

function styleOf(p: MoisturePlot, on: boolean): L.PathOptions {
  const latest = p.moisture?.latest;
  const low = p.moisture?.confidence === "low";
  return {
    color: on ? "#facc15" : "#ffffff",
    weight: on ? 3.5 : 1.2,
    dashArray: !on && latest && low ? "4 4" : undefined,
    fillColor: latest ? MOISTURE[moistureClass(latest.index)].color : NO_DATA,
    fillOpacity: latest ? 0.8 : 0.35,
  };
}

/** Plots coloured by moisture class. Dashed outline = low confidence. */
export default function MoistureMap({
  plots,
  selectedId,
  onSelect,
}: {
  plots: MoisturePlot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef(new Map<string, L.Polygon>());
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!divRef.current) return;
    const layers = layersRef.current;
    const map = L.map(divRef.current, { maxZoom: 20, scrollWheelZoom: false });
    L.tileLayer(ESRI_IMAGERY, { maxNativeZoom: 18, maxZoom: 20, attribution: "ภาพ © Esri, Maxar · เรดาร์ Copernicus Sentinel-1" }).addTo(map);
    const group = L.featureGroup().addTo(map);
    for (const p of plots) {
      const ring = openRing(p.boundary).map(([lng, lat]) => L.latLng(lat, lng));
      if (ring.length < 3) continue;
      const poly = L.polygon(ring, styleOf(p, false));
      const tip = document.createElement("span");
      const latest = p.moisture?.latest;
      tip.textContent = latest ? `${p.name} · ${latest.index} ${MOISTURE[moistureClass(latest.index)].label}` : `${p.name} · ไม่มีข้อมูล`;
      poly.bindTooltip(tip, { sticky: true });
      poly.on("click", () => selectRef.current(p.id));
      poly.addTo(group);
      layers.set(p.id, poly);
    }
    if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [20, 20], maxZoom: 17 });
    else map.setView([14.85, 100.75], 10);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layers.clear();
    };
  }, [plots]);

  useEffect(() => {
    for (const p of plots) {
      const poly = layersRef.current.get(p.id);
      if (!poly) continue;
      const on = p.id === selectedId;
      poly.setStyle(styleOf(p, on));
      if (on) {
        poly.bringToFront();
        if (mapRef.current && !mapRef.current.getBounds().contains(poly.getBounds())) mapRef.current.panTo(poly.getBounds().getCenter());
      }
    }
  }, [plots, selectedId]);

  return <div ref={divRef} className="size-full" />;
}
