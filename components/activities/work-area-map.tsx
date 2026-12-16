"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleDot, Eraser, LocateFixed, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/form";
import { formatRai, formatRaiNganWa, openRing } from "@/lib/geo";
import { metresPerDegree } from "@/lib/growth";
import { formatThaiShortDate } from "@/lib/format";
import { circlesAreaRai, type WorkCircle } from "@/lib/work-areas";
import type { WorkMapData } from "@/app/(app)/activities/work-area-actions";

const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const VIEW_KEY = "gcb-map-view";
const DEFAULT_R = 30;

const handleIcon = (cls: string) =>
  L.divIcon({ className: "", html: `<span class="${cls}"></span>`, iconSize: [24, 24], iconAnchor: [12, 12] });

export interface WorkAreaMapProps {
  data: WorkMapData;
  initial: WorkCircle[];
  onCancel: () => void;
  onConfirm: (circles: WorkCircle[], areaRai: number, useAsRai: boolean) => void;
  /** false = hide "ใส่เป็นไร่ที่ทำจริง" (rai comes from elsewhere, e.g. the delivery) */
  raiOption?: boolean;
}

export default function WorkAreaMap({ data, initial, onCancel, onConfirm, raiOption = true }: WorkAreaMapProps) {
  const [circles, setCircles] = useState<WorkCircle[]>(initial);
  const [sel, setSel] = useState<number | null>(initial.length ? initial.length - 1 : null);
  const [useAsRai, setUseAsRai] = useState(true);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const drawRef = useRef<L.LayerGroup | null>(null);
  const circlesRef = useRef(circles);
  circlesRef.current = circles;
  // Radius for the next circle: the last one the user set, else about 1/10 of the visible map width.
  const lastR = useRef<number | null>(initial.at(-1)?.r ?? null);
  const nextRadius = () => {
    if (lastR.current) return lastR.current;
    const map = mapRef.current;
    if (!map) return DEFAULT_R;
    const b = map.getBounds();
    const c = b.getCenter();
    const w = map.distance([c.lat, b.getWest()], [c.lat, b.getEast()]);
    return Math.max(10, Math.min(300, Math.round(w / 10 / 5) * 5));
  };

  const area = useMemo(() => circlesAreaRai(circles, data.plot.boundary), [circles, data.plot.boundary]);

  // Map with the plot, its neighbours and earlier worked areas (drawn once).
  useEffect(() => {
    if (!divRef.current || mapRef.current) return;
    const map = L.map(divRef.current, { zoomControl: true, maxZoom: 20, tapTolerance: 20 });
    mapRef.current = map;
    L.tileLayer(ESRI_IMAGERY, { maxNativeZoom: 18, maxZoom: 20, attribution: "ภาพ © Esri, Maxar" }).addTo(map);
    L.tileLayer(ESRI_LABELS, { maxNativeZoom: 18, maxZoom: 20 }).addTo(map);

    const base = L.featureGroup().addTo(map);
    for (const n of data.neighbours) {
      L.polygon(openRing(n.boundary).map(([lng, lat]) => [lat, lng] as L.LatLngTuple), {
        color: "#ffffff",
        weight: 1,
        fillOpacity: 0,
        interactive: false,
      })
        .bindTooltip(n.name, { permanent: true, direction: "center", className: "gcb-wa-label" })
        .addTo(base);
    }
    let plotLayer: L.Polygon | null = null;
    if (data.plot.boundary) {
      plotLayer = L.polygon(openRing(data.plot.boundary).map(([lng, lat]) => [lat, lng] as L.LatLngTuple), {
        color: "#22d3ee",
        weight: 3,
        fillOpacity: 0.05,
        interactive: false,
      }).addTo(base);
    }
    for (const r of data.recent) {
      for (const c of r.circles) {
        L.circle([c.lat, c.lng], {
          radius: c.r,
          color: "#e2e8f0",
          weight: 1.5,
          dashArray: "4 4",
          fillColor: "#94a3b8",
          fillOpacity: 0.25,
          interactive: false,
        }).addTo(base);
      }
    }
    drawRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      const c = { lng: e.latlng.lng, lat: e.latlng.lat, r: nextRadius() };
      setCircles((cs) => [...cs, c]);
      setSel(circlesRef.current.length);
    });

    const fit = L.featureGroup();
    if (plotLayer) fit.addLayer(L.polygon(plotLayer.getLatLngs() as L.LatLngExpression[][]));
    for (const c of initial) fit.addLayer(L.circle([c.lat, c.lng], { radius: c.r }));
    if (fit.getLayers().length) map.fitBounds(fit.getBounds(), { padding: [20, 20], maxZoom: 18 });
    else if (base.getLayers().length) map.fitBounds(base.getBounds(), { padding: [20, 20], maxZoom: 17 });
    else {
      try {
        const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
        map.setView(v ? [v.lat, v.lng] : [14.85, 100.75], v ? Math.max(v.zoom, 15) : 10);
      } catch {
        map.setView([14.85, 100.75], 10);
      }
    }
    // The map sits in a dialog that is still animating open.
    const t = setTimeout(() => map.invalidateSize(), 250);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Circles being drawn, with drag handles on the selected one.
  useEffect(() => {
    const layer = drawRef.current;
    if (!layer) return;
    layer.clearLayers();
    circles.forEach((c, i) => {
      const isSel = i === sel;
      const shape = L.circle([c.lat, c.lng], {
        radius: c.r,
        color: isSel ? "#ffffff" : "#f97316",
        weight: isSel ? 3 : 2,
        fillColor: "#f97316",
        fillOpacity: 0.35,
        bubblingMouseEvents: false,
      }).addTo(layer);
      shape.on("click", () => setSel(i));
      if (!isSel) return;

      const { mx } = metresPerDegree(c.lat);
      const centre = L.marker([c.lat, c.lng], { draggable: true, icon: handleIcon("gcb-wa-centre"), keyboard: false }).addTo(layer);
      const edge = L.marker([c.lat, c.lng + c.r / mx], { draggable: true, icon: handleIcon("gcb-wa-edge"), keyboard: false }).addTo(layer);
      centre.on("drag", () => {
        const ll = centre.getLatLng();
        shape.setLatLng(ll);
        edge.setLatLng([ll.lat, ll.lng + c.r / mx]);
      });
      centre.on("dragend", () => {
        const ll = centre.getLatLng();
        setCircles((cs) => cs.map((x, j) => (j === i ? { ...x, lng: ll.lng, lat: ll.lat } : x)));
      });
      const radiusOf = () => Math.max(3, Math.min(2000, shape.getLatLng().distanceTo(edge.getLatLng())));
      edge.on("drag", () => shape.setRadius(radiusOf()));
      edge.on("dragend", () => {
        const r = Math.round(radiusOf());
        lastR.current = r;
        setCircles((cs) => cs.map((x, j) => (j === i ? { ...x, r } : x)));
      });
    });
  }, [circles, sel]);

  function setRadius(r: number) {
    if (sel === null || !Number.isFinite(r)) return;
    const v = Math.max(3, Math.min(2000, Math.round(r)));
    lastR.current = v;
    setCircles((cs) => cs.map((x, j) => (j === sel ? { ...x, r: v } : x)));
  }

  function removeSelected() {
    if (sel === null) return;
    setCircles((cs) => cs.filter((_, j) => j !== sel));
    setSel(null);
  }

  function addAtMyLocation() {
    setGpsError(null);
    if (!("geolocation" in navigator)) {
      setGpsError("อุปกรณ์นี้ไม่รองรับ GPS");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c = { lng: pos.coords.longitude, lat: pos.coords.latitude, r: nextRadius() };
        setCircles((cs) => [...cs, c]);
        setSel(circlesRef.current.length);
        mapRef.current?.setView([c.lat, c.lng], 18);
      },
      () => setGpsError("หาตำแหน่งไม่ได้ กรุณาอนุญาตให้เว็บใช้ตำแหน่ง (GPS)"),
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  const selected = sel !== null ? circles[sel] : null;

  return (
    <div className="space-y-3">
      <style>{CSS}</style>
      <p className="text-xs text-slate-600">
        แตะบนแผนที่ตรงส่วนที่ทำงานวันนี้ จะได้วงกลม 1 วง · ลากจุดกลางเพื่อย้าย · ลากจุดขอบเพื่อขยาย/ย่อ · วาดได้หลายวง
        {!data.plot.boundary && " · แปลงนี้ยังไม่ได้วาดขอบเขต จึงคิดพื้นที่เต็มวงกลม"}
      </p>
      <div className="relative isolate z-0 overflow-hidden rounded-xl border border-slate-200">
        <div ref={divRef} className="h-[55dvh] min-h-[320px] w-full bg-slate-800" />
        <div className="pointer-events-none absolute bottom-2 left-2 z-[1000] flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-white/90 px-2 py-1 text-[11px] text-slate-700 shadow">
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-full bg-orange-500" /> ครั้งนี้
          </span>
          {data.recent.length > 0 && (
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-full border border-dashed border-slate-500 bg-slate-300" /> ทำไปแล้วก่อนหน้า
            </span>
          )}
          <span className="flex items-center gap-1">
            <span className="h-0.5 w-3 bg-cyan-400" /> ขอบแปลง {data.plot.name}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={addAtMyLocation} className="py-2">
          <LocateFixed className="size-4" aria-hidden />
          วางวงกลมตรงที่ฉันยืน
        </Button>
        {selected && (
          <>
            <label className="flex items-center gap-1.5 text-sm text-slate-700">
              <CircleDot className="size-4 text-orange-500" aria-hidden />
              รัศมี
              <input
                type="number"
                inputMode="numeric"
                min={3}
                max={2000}
                value={selected.r}
                onChange={(e) => setRadius(Number(e.target.value))}
                className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-sm"
              />
              ม.
            </label>
            <Button type="button" variant="ghost" onClick={removeSelected} className="py-2 text-rose-700">
              <Trash2 className="size-4" aria-hidden />
              ลบวงนี้
            </Button>
          </>
        )}
        {circles.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setCircles([]);
              setSel(null);
            }}
            className="py-2"
          >
            <Eraser className="size-4" aria-hidden />
            ล้างทั้งหมด
          </Button>
        )}
      </div>
      {gpsError && <p className="text-xs text-rose-700">{gpsError}</p>}

      {data.recent.length > 0 && (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer">งานก่อนหน้าในแปลงนี้ ({data.recent.length})</summary>
          <ul className="mt-1 space-y-0.5 pl-4">
            {data.recent.slice(0, 10).map((r) => (
              <li key={r.key}>
                {r.date ? formatThaiShortDate(r.date) : "ไม่มีวันที่"} · {r.taskName} · {r.circles.length} วง ≈{" "}
                {formatRai(circlesAreaRai(r.circles, data.plot.boundary))} ไร่
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-orange-50 px-3 py-2">
        <p className="text-sm text-orange-900">
          {circles.length} วง · พื้นที่ ≈ <b>{formatRai(area)} ไร่</b> ({formatRaiNganWa(area)})
          {data.plot.boundary && " ในขอบแปลง"}
        </p>
        {raiOption && <label className="flex items-center gap-1.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={useAsRai}
            onChange={(e) => setUseAsRai(e.target.checked)}
            className="size-4 accent-emerald-700"
          />
          ใส่เป็น “ไร่ที่ทำจริง”
        </label>}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          <X className="size-4" aria-hidden />
          ยกเลิก
        </Button>
        <Button type="button" onClick={() => onConfirm(circles, area, raiOption && useAsRai)}>
          <Check className="size-4" aria-hidden />
          ใช้พื้นที่นี้
        </Button>
      </div>
    </div>
  );
}

const CSS = `
.gcb-wa-centre { display:block; width:24px; height:24px; border-radius:9999px; background:#f97316; border:3px solid #fff; box-shadow:0 1px 4px rgba(0,0,0,.5); }
.gcb-wa-edge { display:block; width:20px; height:20px; margin:2px; border-radius:4px; background:#fff; border:3px solid #f97316; box-shadow:0 1px 4px rgba(0,0,0,.5); }
.gcb-wa-label { background: rgba(15,23,42,.55); border:0; box-shadow:none; color:#fff; font-size:10px; padding:0 4px; }
.gcb-wa-label::before { display:none; }
.leaflet-container { font-family: inherit; }
`;
