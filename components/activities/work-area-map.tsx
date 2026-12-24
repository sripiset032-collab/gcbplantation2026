"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Circle, CircleDot, Eraser, LocateFixed, PenLine, Square, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/form";
import { formatRai, formatRaiNganWa, openRing } from "@/lib/geo";
import { metresPerDegree } from "@/lib/growth";
import { formatThaiShortDate } from "@/lib/format";
import { circlesAreaRai, polygonShape, rectShape, type WorkCircle } from "@/lib/work-areas";

export type WorkShapeMode = "circle" | "rect" | "poly";
const MODE_LABEL: Record<WorkShapeMode, string> = { circle: "วงกลม", rect: "สี่เหลี่ยม", poly: "วาดเอง" };
const ll = (c: [number, number]) => [c[1], c[0]] as L.LatLngTuple;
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
  /** shape picked when the dialog opens (step 48b) */
  defaultShape?: WorkShapeMode;
}

export default function WorkAreaMap({ data, initial, onCancel, onConfirm, raiOption = true, defaultShape = "circle" }: WorkAreaMapProps) {
  const [circles, setCircles] = useState<WorkCircle[]>(initial);
  const [mode, setModeState] = useState<WorkShapeMode>(defaultShape);
  const [draft, setDraft] = useState<[number, number][]>([]);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const setMode = (m: WorkShapeMode) => {
    setModeState(m);
    setDraft([]);
  };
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

  // A hand-drawn shape with 3+ corners counts even before "เสร็จ" is pressed (step 48c).
  const shapes = useMemo(() => (mode === "poly" && draft.length >= 3 ? [...circles, polygonShape(draft)] : circles), [circles, draft, mode]);
  const inPlot = useMemo(() => circlesAreaRai(shapes, data.plot.boundary), [shapes, data.plot.boundary]);
  // Step 68: whole drawn area (what Ling and other apps show), and how much falls in each neighbouring plot.
  const whole = useMemo(() => (data.plot.boundary ? circlesAreaRai(shapes, null) : inPlot), [shapes, data.plot.boundary, inPlot]);
  const inOthers = useMemo(() => {
    if (!data.plot.boundary || !shapes.length || whole - inPlot < 0.01) return [];
    const { mx, my } = metresPerDegree(shapes[0].lat);
    const minLng = Math.min(...shapes.map((c) => c.lng - c.r / mx));
    const maxLng = Math.max(...shapes.map((c) => c.lng + c.r / mx));
    const minLat = Math.min(...shapes.map((c) => c.lat - c.r / my));
    const maxLat = Math.max(...shapes.map((c) => c.lat + c.r / my));
    return data.neighbours
      .filter((n) => {
        const ring = openRing(n.boundary);
        return !(Math.max(...ring.map((q) => q[0])) < minLng || Math.min(...ring.map((q) => q[0])) > maxLng || Math.max(...ring.map((q) => q[1])) < minLat || Math.min(...ring.map((q) => q[1])) > maxLat);
      })
      .map((n) => ({ name: n.name, rai: circlesAreaRai(shapes, n.boundary) }))
      .filter((x) => x.rai >= 0.01)
      .sort((a, b) => b.rai - a.rai);
  }, [shapes, data.neighbours, data.plot.boundary, whole, inPlot]);
  const outside = Math.max(0, whole - inPlot);
  const [useWhole, setUseWhole] = useState(false);
  const area = data.plot.boundary && useWhole ? whole : inPlot;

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
    // Earlier work on this plot: one colour per day, with its date, so you can see what was done when.
    const PALETTE = ["#38bdf8", "#a78bfa", "#facc15", "#34d399", "#f472b6", "#94a3b8"];
    data.recent.forEach((r, k) => {
      const col = PALETTE[k % PALETTE.length];
      const label = r.date ? formatThaiShortDate(r.date) : "ไม่มีวันที่";
      for (const c of r.circles) {
        const style = { color: col, weight: 1.5, dashArray: "4 4", fillColor: col, fillOpacity: 0.2, interactive: false };
        (c.pts ? L.polygon(c.pts.map(ll), style) : L.circle([c.lat, c.lng], { ...style, radius: c.r }))
          .bindTooltip(label, { permanent: true, direction: "center", className: "gcb-wa-label" })
          .addTo(base);
      }
    });
    drawRef.current = L.layerGroup().addTo(map);
    draftLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      const pt: [number, number] = [e.latlng.lng, e.latlng.lat];
      if (modeRef.current === "rect") {
        const first = draftRef.current[0];
        if (!first) {
          setDraft([pt]);
          return;
        }
        setDraft([]);
        setCircles((cs) => [...cs, rectShape(first, pt)]);
        setSel(circlesRef.current.length);
        return;
      }
      if (modeRef.current === "poly") {
        setDraft((d) => [...d, pt]);
        return;
      }
      const c = { lng: pt[0], lat: pt[1], r: nextRadius() };
      setCircles((cs) => [...cs, c]);
      setSel(circlesRef.current.length);
    });

    const fit = L.featureGroup();
    if (plotLayer) fit.addLayer(L.polygon(plotLayer.getLatLngs() as L.LatLngExpression[][]));
    for (const c of initial) fit.addLayer(c.pts ? L.polygon(c.pts.map(ll)) : L.circle([c.lat, c.lng], { radius: c.r }));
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
      if (c.pts) {
        const poly = L.polygon(c.pts.map(ll), {
          color: isSel ? "#ffffff" : "#f97316",
          weight: isSel ? 3 : 2,
          fillColor: "#f97316",
          fillOpacity: 0.35,
          bubblingMouseEvents: false,
        }).addTo(layer);
        poly.on("click", () => setSel(i));
        if (!isSel) return;
        const pts = c.pts.map((q) => [...q] as [number, number]);
        pts.forEach((q, k) => {
          const h = L.marker(ll(q), { draggable: true, icon: handleIcon("gcb-wa-edge"), keyboard: false }).addTo(layer);
          h.on("drag", () => {
            const p2 = h.getLatLng();
            pts[k] = [p2.lng, p2.lat];
            poly.setLatLngs(pts.map(ll));
          });
          h.on("dragend", () => setCircles((cs) => cs.map((x, j) => (j === i ? polygonShape(pts) : x))));
        });
        const centre = L.marker([c.lat, c.lng], { draggable: true, icon: handleIcon("gcb-wa-centre"), keyboard: false }).addTo(layer);
        const moved = () => {
          const p2 = centre.getLatLng();
          return pts.map(([x, y]) => [x + p2.lng - c.lng, y + p2.lat - c.lat] as [number, number]);
        };
        centre.on("drag", () => poly.setLatLngs(moved().map(ll)));
        centre.on("dragend", () => setCircles((cs) => cs.map((x, j) => (j === i ? polygonShape(moved()) : x))));
        return;
      }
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

  // Corners being placed (rectangle: first corner; hand-drawn: every corner so far).
  useEffect(() => {
    const layer = draftLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!draft.length) return;
    if (draft.length >= 3)
      L.polygon(draft.map(ll), { color: "#ffffff", weight: 2, dashArray: "5 5", fillColor: "#f97316", fillOpacity: 0.3, interactive: false }).addTo(layer);
    else if (draft.length > 1) L.polyline(draft.map(ll), { color: "#ffffff", weight: 2, dashArray: "5 5", interactive: false }).addTo(layer);
    for (const q of draft) L.circleMarker(ll(q), { radius: 6, color: "#ffffff", weight: 2, fillColor: "#f97316", fillOpacity: 1, interactive: false }).addTo(layer);
  }, [draft]);

  function finishPolygon() {
    if (draft.length < 3) return;
    setCircles((cs) => [...cs, polygonShape(draft)]);
    setSel(circles.length);
    setDraft([]);
  }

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
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-700">รูปทรง:</span>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {(["circle", "rect", "poly"] as WorkShapeMode[]).map((m) => {
            const Icon = m === "circle" ? Circle : m === "rect" ? Square : PenLine;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                aria-pressed={mode === m}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${mode === m ? "bg-orange-500 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                <Icon className="size-3.5" aria-hidden /> {MODE_LABEL[m]}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-slate-600">
        {mode === "circle" && "แตะบนแผนที่ตรงส่วนที่ทำงาน จะได้วงกลม 1 วง · ลากจุดกลางเพื่อย้าย · ลากจุดขอบเพื่อขยาย/ย่อ"}
        {mode === "rect" && (draft.length ? "แตะมุมตรงข้าม (ทแยง) เพื่อปิดสี่เหลี่ยม" : "แตะมุมที่ 1 แล้วแตะมุมตรงข้าม (ทแยง) · เลือกรูปแล้วลากมุมเพื่อปรับ ลากจุดกลางเพื่อย้าย")}
        {mode === "poly" && "แตะทีละมุมรอบพื้นที่ (อย่างน้อย 3 จุด) แล้วกด “เสร็จ” · ลากมุมเพื่อปรับภายหลังได้"}
        {" · วาดได้หลายรูป"}
        {!data.plot.boundary && " · แปลงนี้ยังไม่ได้วาดขอบเขต จึงคิดพื้นที่เต็มรูป"}
      </p>
      {mode === "poly" && draft.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-orange-50 px-3 py-2">
          <span className="text-xs text-orange-900">วางแล้ว {draft.length} จุด</span>
          <Button type="button" onClick={finishPolygon} disabled={draft.length < 3} className="py-1.5">
            <Check className="size-4" aria-hidden /> เสร็จ
          </Button>
          <Button type="button" variant="ghost" onClick={() => setDraft((d) => d.slice(0, -1))} className="py-1.5">
            <Undo2 className="size-4" aria-hidden /> ย้อนจุด
          </Button>
          <Button type="button" variant="ghost" onClick={() => setDraft([])} className="py-1.5">
            <X className="size-4" aria-hidden /> ยกเลิก
          </Button>
        </div>
      )}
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
            {!selected.pts && <label className="flex items-center gap-1.5 text-sm text-slate-700">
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
            </label>}
            <Button type="button" variant="ghost" onClick={removeSelected} className="py-2 text-rose-700">
              <Trash2 className="size-4" aria-hidden />
              {selected.pts ? "ลบรูปนี้" : "ลบวงนี้"}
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
        <details open className="text-xs text-slate-600">
          <summary className="cursor-pointer">งานก่อนหน้าในแปลงนี้ ({data.recent.length}) · วันที่แสดงบนแผนที่</summary>
          <ul className="mt-1 space-y-0.5 pl-4">
            {data.recent.slice(0, 10).map((r) => (
              <li key={r.key}>
                {r.date ? formatThaiShortDate(r.date) : "ไม่มีวันที่"} · {r.taskName} · {r.circles.length} รูป ≈{" "}
                {formatRai(circlesAreaRai(r.circles, null))} ไร่
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-orange-50 px-3 py-2">
        <div className="w-full space-y-1 text-sm text-orange-900">
          <p>
            {shapes.length} รูป · วาดทั้งหมด ≈ <b>{formatRai(whole)} ไร่</b> ({formatRaiNganWa(whole)})
          </p>
          {data.plot.boundary && shapes.length > 0 && (
            <p className="text-xs">
              อยู่ในขอบแปลง {data.plot.name} ≈ <b>{formatRai(inPlot)} ไร่</b> ({formatRaiNganWa(inPlot)})
              {outside >= 0.01 && (
                <>
                  {" · "}นอกขอบแปลง ≈ {formatRai(outside)} ไร่
                  {inOthers.length > 0 && <> (อยู่ใน {inOthers.map((x) => `${x.name} ${formatRai(x.rai)} ไร่`).join(", ")})</>}
                </>
              )}
            </p>
          )}
          {data.plot.boundary && shapes.length > 0 && outside >= 0.01 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5">
                <input type="radio" name="wa-use" checked={!useWhole} onChange={() => setUseWhole(false)} className="accent-emerald-700" />
                ใช้ไร่ในขอบแปลง {data.plot.name} ({formatRai(inPlot)} ไร่)
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="radio" name="wa-use" checked={useWhole} onChange={() => setUseWhole(true)} className="accent-emerald-700" />
                ใช้ไร่ทั้งหมดที่วาด ({formatRai(whole)} ไร่)
              </label>
            </div>
          )}
          {data.plot.boundary && shapes.length > 0 && outside > inPlot && inOthers.length > 0 && (
            <p className="rounded-md bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">
              ส่วนใหญ่อยู่ในแปลง {inOthers[0].name} · ถ้างานนี้ทำที่ {inOthers[0].name} ควรบันทึกที่แปลงนั้น (จะไม่นับไร่ซ้ำ) · ถ้าขอบแปลงในระบบคลาดเคลื่อน เลือก “ใช้ไร่ทั้งหมดที่วาด”
            </p>
          )}
          {data.plot.boundary && shapes.length > 0 && inPlot < 0.005 && (
            <p className="text-xs font-medium text-rose-700">
              รูปที่วาดอยู่นอกขอบแปลง {data.plot.name} (เส้นสีฟ้า) จึงคิดในขอบแปลงได้ 0 ไร่ · ย้ายหรือวาดใหม่ให้อยู่ในขอบแปลง
            </p>
          )}
        </div>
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
        {mode === "rect" && draft.length === 1 && <span className="self-center text-xs text-orange-800">ยังแตะมุมที่ 2 ไม่ครบ</span>}
        <Button type="button" onClick={() => onConfirm(shapes, area, raiOption && useAsRai)}>
          <Check className="size-4" aria-hidden />
          {raiOption ? "ใช้พื้นที่นี้" : "บันทึกพื้นที่นี้"}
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
