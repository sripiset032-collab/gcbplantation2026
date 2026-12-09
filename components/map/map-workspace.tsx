"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  Crosshair,
  Eraser,
  Info,
  LocateFixed,
  MapPin,
  Maximize2,
  PencilLine,
  Save,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Button, FormError, inputClass } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { clearSubPlotBoundary, saveSubPlotBoundary } from "@/app/(app)/map/actions";
import {
  PLOT_STATUS,
  formatRai,
  formatRaiNganWa,
  openRing,
  parseLatLng,
  plotStatus,
  pointInRing,
  polygonAreaRai,
  toPolygon,
  type LngLat,
  type PlotStatus,
} from "@/lib/geo";
import { formatThaiShortDate } from "@/lib/format";
import type { MapPlot, MapWorkspaceProps } from "@/components/map/types";

// Free satellite imagery from Esri (no API key). Labels are an optional overlay.
const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const OSM_STREETS = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ESRI_ATTRIBUTION = "ภาพ © Esri, Maxar, Earthstar Geographics";

/** Central Thailand (Lopburi–Saraburi) until plots are drawn or the user moves the map. */
const DEFAULT_CENTER: L.LatLngExpression = [14.85, 100.75];
const DEFAULT_ZOOM = 10;
const LABEL_MIN_ZOOM = 15;
const VIEW_KEY = "gcb-map-view";

type Mode = "view" | "draw";
type Filter = "all" | "drawn" | "missing";

const toLatLng = ([lng, lat]: LngLat): L.LatLngTuple => [lat, lng];

function vertexIcon(active: boolean, first: boolean) {
  return L.divIcon({
    className: "",
    html: `<span class="gcb-vertex${active ? " is-active" : ""}${first ? " is-first" : ""}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

const midIcon = L.divIcon({ className: "", html: '<span class="gcb-mid"></span>', iconSize: [18, 18], iconAnchor: [9, 9] });

function readSavedView(): { lat: number; lng: number; zoom: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
    return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Number.isFinite(v.zoom) ? v : null;
  } catch {
    return null;
  }
}

export default function MapWorkspace({ plots: serverPlots, scopeName, canEdit, ready, today }: MapWorkspaceProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Saved changes shown immediately, before the server data refreshes.
  const [overrides, setOverrides] = useState<Record<string, Partial<MapPlot>>>({});
  const plots = useMemo(
    () => serverPlots.map((p) => (overrides[p.id] ? { ...p, ...overrides[p.id] } : p)),
    [serverPlots, overrides],
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState<LngLat[]>([]);
  const [activeVertex, setActiveVertex] = useState<number | null>(null);
  const [updateArea, setUpdateArea] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [goto, setGoto] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [myLocation, setMyLocation] = useState<LngLat | null>(null);

  const selected = plots.find((p) => p.id === selectedId) ?? null;

  // --- Leaflet objects (created once) ---
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const plotLayerRef = useRef<L.FeatureGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const gpsLayerRef = useRef<L.LayerGroup | null>(null);
  const polysRef = useRef(new Map<string, L.Polygon>());

  // Refs so Leaflet event handlers always see the latest React state.
  const modeRef = useRef(mode);
  const draftRef = useRef(draft);
  const activeRef = useRef(activeVertex);
  modeRef.current = mode;
  draftRef.current = draft;
  activeRef.current = activeVertex;

  const addPoint = useCallback((pt: LngLat) => {
    const d = draftRef.current;
    const at = activeRef.current == null ? d.length : activeRef.current + 1;
    setDraft([...d.slice(0, at), pt, ...d.slice(at)]);
    setActiveVertex(at);
  }, []);

  useEffect(() => {
    if (!divRef.current || mapRef.current) return;
    const map = L.map(divRef.current, { zoomControl: false, maxZoom: 20, tapTolerance: 20 });
    mapRef.current = map;
    L.control.zoom({ position: "topleft", zoomInTitle: "ซูมเข้า", zoomOutTitle: "ซูมออก" }).addTo(map);

    const satellite = L.tileLayer(ESRI_IMAGERY, { maxNativeZoom: 18, maxZoom: 20, attribution: ESRI_ATTRIBUTION });
    const labels = L.tileLayer(ESRI_LABELS, { maxNativeZoom: 18, maxZoom: 20 });
    const streets = L.tileLayer(OSM_STREETS, { maxNativeZoom: 19, maxZoom: 20, attribution: "© OpenStreetMap" });
    satellite.addTo(map);
    labels.addTo(map);
    L.control
      .layers({ "ภาพดาวเทียม": satellite, "แผนที่ถนน": streets }, { "ชื่อสถานที่": labels }, { position: "topright" })
      .addTo(map);
    L.control.scale({ metric: true, imperial: false, position: "bottomright" }).addTo(map);

    plotLayerRef.current = L.featureGroup().addTo(map);
    draftLayerRef.current = L.layerGroup().addTo(map);
    gpsLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (modeRef.current === "draw") addPoint([e.latlng.lng, e.latlng.lat]);
    });

    const syncLabels = () => {
      divRef.current?.classList.toggle("gcb-hide-labels", map.getZoom() < LABEL_MIN_ZOOM);
    };
    map.on("zoomend", syncLabels);
    map.on("moveend", () => {
      const c = map.getCenter();
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify({ lat: c.lat, lng: c.lng, zoom: map.getZoom() }));
      } catch {
        /* private mode */
      }
    });

    const saved = readSavedView();
    if (saved) map.setView([saved.lat, saved.lng], saved.zoom);
    else map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    syncLabels();

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [addPoint]);

  // --- Draw saved boundaries, coloured by status ---
  useEffect(() => {
    const layer = plotLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    polysRef.current.clear();
    for (const p of plots) {
      if (!p.boundary) continue;
      if (mode === "draw" && p.id === selectedId) continue; // shown as the editable draft instead
      const { color } = PLOT_STATUS[plotStatus(p.plantingDate, p.lastCutDate, today).status];
      const isSel = p.id === selectedId;
      const poly = L.polygon(openRing(p.boundary).map(toLatLng), {
        color: isSel ? "#ffffff" : color,
        weight: isSel ? 4 : 2,
        fillColor: color,
        fillOpacity: isSel ? 0.45 : 0.28,
      });
      poly.bindTooltip(p.name, { permanent: true, direction: "center", className: "gcb-plot-label" });
      poly.on("click", (e) => {
        if (modeRef.current === "draw") return; // let the click add a point
        L.DomEvent.stopPropagation(e);
        setSelectedId(p.id);
      });
      poly.addTo(layer);
      polysRef.current.set(p.id, poly);
    }
  }, [plots, selectedId, mode, today]);

  // --- Zoom to all drawn plots when the page opens or the Source filter changes ---
  const fittedScope = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    const layer = plotLayerRef.current;
    if (!map || !layer || fittedScope.current === scopeName) return;
    fittedScope.current = scopeName;
    if (layer.getLayers().length) map.fitBounds(layer.getBounds(), { padding: [24, 24], maxZoom: 17 });
  }, [scopeName, plots]);

  // --- Editable draft (vertices can be dragged; ◦ midpoints add a corner) ---
  useEffect(() => {
    const layer = draftLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    divRef.current?.classList.toggle("gcb-drawing", mode === "draw");
    if (mode !== "draw") return;

    const latlngs = draft.map(toLatLng);
    const style = { color: "#facc15", weight: 3, dashArray: "6 6", fillColor: "#facc15", fillOpacity: 0.2 };
    const shape = draft.length >= 3 ? L.polygon(latlngs, style) : L.polyline(latlngs, style);
    shape.addTo(layer);

    draft.forEach((pt, i) => {
      const m = L.marker(toLatLng(pt), {
        draggable: true,
        icon: vertexIcon(i === activeVertex, i === 0),
        keyboard: false,
        zIndexOffset: 1000,
      });
      m.on("drag", () => {
        latlngs[i] = [m.getLatLng().lat, m.getLatLng().lng];
        shape.setLatLngs(latlngs);
      });
      m.on("dragend", () => {
        const ll = m.getLatLng();
        setDraft((d) => d.map((p, j) => (j === i ? [ll.lng, ll.lat] : p)));
        setActiveVertex(i);
      });
      m.on("click", () => setActiveVertex(i));
      m.addTo(layer);
    });

    if (draft.length >= 2) {
      const edges = draft.length >= 3 ? draft.length : 1;
      for (let i = 0; i < edges; i++) {
        const a = draft[i];
        const b = draft[(i + 1) % draft.length];
        const mid: LngLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const m = L.marker(toLatLng(mid), { draggable: true, icon: midIcon, keyboard: false, opacity: 0.9 });
        const insert = (pt: LngLat) => {
          setDraft((d) => [...d.slice(0, i + 1), pt, ...d.slice(i + 1)]);
          setActiveVertex(i + 1);
        };
        m.on("click", () => insert(mid));
        m.on("dragend", () => insert([m.getLatLng().lng, m.getLatLng().lat]));
        m.addTo(layer);
      }
    }
  }, [draft, activeVertex, mode]);

  // --- Derived numbers ---
  const draftArea = draft.length >= 3 ? polygonAreaRai(toPolygon(draft)) : 0;
  const drawnCount = plots.filter((p) => p.boundary).length;
  const drawnRai = plots.reduce((s, p) => s + (p.boundary ? (p.boundaryAreaRai ?? 0) : 0), 0);
  const recordedRai = plots.reduce((s, p) => s + p.areaRai, 0);

  const standingIn = useMemo(() => {
    if (!myLocation) return null;
    return plots.find((p) => p.boundary && pointInRing(myLocation, openRing(p.boundary))) ?? null;
  }, [myLocation, plots]);

  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plots.filter(
      (p) =>
        (filter === "all" || (filter === "drawn" ? !!p.boundary : !p.boundary)) &&
        (!q || p.name.toLowerCase().includes(q) || p.plantName.toLowerCase().includes(q)),
    );
  }, [plots, search, filter]);

  // --- Actions ---
  function zoomTo(id: string) {
    const poly = polysRef.current.get(id);
    if (poly && mapRef.current) mapRef.current.fitBounds(poly.getBounds(), { padding: [40, 40], maxZoom: 18 });
  }

  function select(id: string) {
    if (mode === "draw") return;
    setSelectedId(id);
    setError(null);
    setNotice(null);
    zoomTo(id);
  }

  function startDraw() {
    if (!selected) return;
    const ring = openRing(selected.boundary);
    setDraft(ring);
    setActiveVertex(ring.length ? ring.length - 1 : null);
    setUpdateArea(false);
    setMode("draw");
    setError(null);
    setNotice(null);
  }

  function cancelDraw() {
    setMode("view");
    setDraft([]);
    setActiveVertex(null);
    setError(null);
  }

  function removePoint() {
    if (!draft.length) return;
    const i = activeVertex ?? draft.length - 1;
    setDraft(draft.filter((_, j) => j !== i));
    setActiveVertex(draft.length > 1 ? Math.max(0, i - 1) : null);
  }

  function save() {
    if (!selected || draft.length < 3) return;
    const geometry = toPolygon(draft);
    const id = selected.id;
    setError(null);
    startTransition(async () => {
      const res = await saveSubPlotBoundary({ subPlotId: id, geometry, updateArea });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOverrides((o) => ({
        ...o,
        [id]: {
          boundary: geometry,
          boundaryAreaRai: res.areaRai,
          boundaryUpdatedAt: new Date().toISOString(),
          ...(updateArea && res.areaRai !== null ? { areaRai: res.areaRai } : {}),
        },
      }));
      setMode("view");
      setDraft([]);
      setActiveVertex(null);
      setNotice(`บันทึกขอบเขต ${selected.name} แล้ว (${formatRai(res.areaRai ?? 0)} ไร่)`);
      router.refresh();
    });
  }

  function locateMe() {
    const map = mapRef.current;
    if (!map) return;
    setError(null);
    map.once("locationfound", (e: L.LocationEvent) => {
      const gps = gpsLayerRef.current!;
      gps.clearLayers();
      L.circle(e.latlng, { radius: e.accuracy, color: "#2563eb", weight: 1, fillOpacity: 0.1 }).addTo(gps);
      L.circleMarker(e.latlng, { radius: 7, color: "#fff", weight: 2, fillColor: "#2563eb", fillOpacity: 1 }).addTo(gps);
      setMyLocation([e.latlng.lng, e.latlng.lat]);
    });
    map.once("locationerror", () =>
      setError("หาตำแหน่งไม่ได้ กรุณาอนุญาตให้เว็บใช้ตำแหน่ง (GPS) ในเบราว์เซอร์ แล้วลองใหม่"),
    );
    map.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true });
  }

  function goToCoords(e: React.FormEvent) {
    e.preventDefault();
    const ll = parseLatLng(goto);
    if (!ll) {
      setError("รูปแบบพิกัดไม่ถูกต้อง ตัวอย่าง: 14.85, 100.75");
      return;
    }
    setError(null);
    mapRef.current?.setView([ll.lat, ll.lng], 17);
  }

  function fitAll() {
    const layer = plotLayerRef.current;
    if (mapRef.current && layer?.getLayers().length) {
      mapRef.current.fitBounds(layer.getBounds(), { padding: [24, 24], maxZoom: 17 });
    }
  }

  const selStatus = selected ? plotStatus(selected.plantingDate, selected.lastCutDate, today) : null;

  return (
    <div className="space-y-4">
      <style>{MAP_CSS}</style>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">แผนที่แปลง · {scopeName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            วาดแล้ว {drawnCount}/{plots.length} แปลง · ตามแผนที่ {formatRai(drawnRai)} ไร่ · ในระบบ{" "}
            {formatRai(recordedRai)} ไร่
          </p>
        </div>
        <form onSubmit={goToCoords} className="flex w-full gap-2 sm:w-auto">
          <input
            value={goto}
            onChange={(e) => setGoto(e.target.value)}
            placeholder="ไปที่พิกัด เช่น 14.85, 100.75"
            className={clsx(inputClass, "sm:w-64")}
            aria-label="ไปที่พิกัด"
          />
          <Button type="submit" variant="secondary" title="ไปที่พิกัด">
            <MapPin className="size-4" aria-hidden />
          </Button>
          <Button type="button" variant="secondary" onClick={locateMe} title="ตำแหน่งของฉัน (GPS)">
            <LocateFixed className="size-4" aria-hidden />
            <span className="hidden sm:inline">ตำแหน่งฉัน</span>
          </Button>
        </form>
      </div>

      {!ready && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          ยังไม่ได้รันไฟล์ SQL ของ step 21 (<code>step21-plot-map.sql</code>) ใน Supabase จึงดูแผนที่ได้แต่ยังบันทึกขอบเขตแปลงไม่ได้
        </p>
      )}
      {myLocation && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
          {standingIn ? (
            <>
              คุณอยู่ในแปลง <b>{standingIn.name}</b>
              {standingIn.plantName && ` (${standingIn.plantName})`}
            </>
          ) : (
            "ตำแหน่งของคุณไม่อยู่ในแปลงที่วาดไว้"
          )}
        </p>
      )}
      <FormError message={error} />
      {notice && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          {/* Selected plot / drawing toolbar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            {mode === "draw" && selected ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-700">
                    กำลังวาด <b>{selected.name}</b> · {draft.length} จุด
                  </p>
                  <p className="text-sm font-semibold text-emerald-800">
                    {draft.length >= 3 ? `${formatRai(draftArea)} ไร่ (${formatRaiNganWa(draftArea)})` : "—"}
                  </p>
                </div>
                <p className="flex items-start gap-1.5 text-xs text-slate-500">
                  <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  แตะบนแผนที่ตามมุมแปลงทีละจุด · ลากจุดเหลืองเพื่อขยับ · แตะ/ลากวงกลมเล็กระหว่างจุดเพื่อเพิ่มมุม ·
                  แตะจุดแล้วกด &ldquo;ลบจุด&rdquo; เพื่อลบ
                </p>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={updateArea}
                    onChange={(e) => setUpdateArea(e.target.checked)}
                    className="size-4 rounded border-slate-300 text-emerald-700"
                  />
                  ปรับพื้นที่ในระบบเป็นค่าตามแผนที่ (ตอนนี้ในระบบ {formatRai(selected.areaRai)} ไร่)
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={removePoint} disabled={!draft.length}>
                    <Undo2 className="size-4" aria-hidden />
                    ลบจุด
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDraft([]);
                      setActiveVertex(null);
                    }}
                    disabled={!draft.length}
                  >
                    <Eraser className="size-4" aria-hidden />
                    ล้างทั้งหมด
                  </Button>
                  <Button variant="ghost" onClick={cancelDraw}>
                    <X className="size-4" aria-hidden />
                    ยกเลิก
                  </Button>
                  <Button onClick={save} pending={pending} disabled={draft.length < 3 || !ready} className="ml-auto">
                    <Save className="size-4" aria-hidden />
                    บันทึกขอบเขต
                  </Button>
                </div>
              </div>
            ) : selected && selStatus ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 sm:flex-1">
                  <p className="flex items-center gap-2 font-semibold text-slate-900">
                    <StatusDot status={selStatus.status} />
                    <span className="truncate">{selected.name}</span>
                    <span className="shrink-0 text-xs font-normal text-slate-500">{selected.plantName}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {PLOT_STATUS[selStatus.status].label}
                    {selStatus.ageDays !== null &&
                      selStatus.ageDays >= 0 &&
                      ` · อายุ ${selStatus.ageDays} วัน${selStatus.since === "cut" ? "หลังตัด" : "หลังปลูก"}`}
                    {" · "}ในระบบ {formatRai(selected.areaRai)} ไร่
                    {selected.boundaryAreaRai !== null && selected.boundary && (
                      <>
                        {" · "}ตามแผนที่ <b>{formatRai(selected.boundaryAreaRai)} ไร่</b> (
                        {formatRaiNganWa(selected.boundaryAreaRai)})
                        <AreaDiff recorded={selected.areaRai} measured={selected.boundaryAreaRai} />
                      </>
                    )}
                  </p>
                  {selected.boundaryUpdatedAt && selected.boundary && (
                    <p className="text-xs text-slate-400">
                      แก้ไขขอบเขตล่าสุด {formatThaiShortDate(selected.boundaryUpdatedAt)}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {selected.boundary && (
                    <Button variant="secondary" onClick={() => zoomTo(selected.id)} title="ซูมไปที่แปลง">
                      <Crosshair className="size-4" aria-hidden />
                    </Button>
                  )}
                  {canEdit && (
                    <Button onClick={startDraw} disabled={!ready}>
                      <PencilLine className="size-4" aria-hidden />
                      {selected.boundary ? "แก้ไขขอบเขต" : "วาดขอบเขต"}
                    </Button>
                  )}
                  {canEdit && selected.boundary && (
                    <Button variant="ghost" onClick={() => setConfirmClear(true)} title="ลบขอบเขต">
                      <Trash2 className="size-4 text-rose-600" aria-hidden />
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value=""
                  onChange={(e) => e.target.value && select(e.target.value)}
                  className={clsx(inputClass, "sm:max-w-xs")}
                  aria-label="เลือกแปลงย่อย"
                >
                  <option value="">เลือกแปลงย่อย…</option>
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.boundary ? "" : " (ยังไม่วาด)"}
                    </option>
                  ))}
                </select>
                <p className="text-sm text-slate-500">
                  {canEdit ? "เลือกแปลง แล้วกด “วาดขอบเขต”" : "แตะที่แปลงบนแผนที่เพื่อดูรายละเอียด"}
                </p>
              </div>
            )}
          </div>

          {/* Map */}
          <div className="relative isolate z-0 overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
            <div
              ref={divRef}
              // Static className: Leaflet adds its own classes to this element, React must not overwrite them.
              className="h-[62dvh] min-h-[420px] w-full bg-slate-800 lg:h-[calc(100dvh-300px)]"
            />
            <button
              type="button"
              onClick={fitAll}
              title="ดูทุกแปลง"
              className="absolute left-[10px] top-[84px] z-[1000] grid size-[34px] place-items-center rounded-md border-2 border-black/20 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Maximize2 className="size-4" aria-hidden />
            </button>
            <div className="pointer-events-none absolute bottom-7 left-2 z-[1000] flex max-w-[calc(100%-120px)] flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-700 shadow">
              {(Object.keys(PLOT_STATUS) as PlotStatus[]).map((s) => (
                <span key={s} className="flex items-center gap-1" title={PLOT_STATUS[s].hint}>
                  <StatusDot status={s} />
                  {PLOT_STATUS[s].label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Plot list */}
        <aside className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:flex lg:max-h-[calc(100dvh-200px)] lg:flex-col">
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาแปลง"
                className={clsx(inputClass, "pl-9")}
              />
            </div>
            <div className="flex gap-1 text-xs">
              {(
                [
                  ["all", `ทั้งหมด ${plots.length}`],
                  ["drawn", `วาดแล้ว ${drawnCount}`],
                  ["missing", `ยังไม่วาด ${plots.length - drawnCount}`],
                ] as [Filter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={clsx(
                    "rounded-full px-2.5 py-1 font-medium",
                    filter === id ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <ul className="max-h-[50dvh] divide-y divide-slate-100 overflow-y-auto lg:max-h-none lg:flex-1">
            {listed.map((p) => {
              const st = plotStatus(p.plantingDate, p.lastCutDate, today).status;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => select(p.id)}
                    disabled={mode === "draw"}
                    className={clsx(
                      "flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm transition hover:bg-slate-50 disabled:cursor-not-allowed",
                      p.id === selectedId && "bg-emerald-50",
                    )}
                  >
                    <StatusDot status={st} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800">{p.name}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {p.plantName} · {formatRai(p.areaRai)} ไร่
                        {p.boundary && p.boundaryAreaRai !== null && ` · แผนที่ ${formatRai(p.boundaryAreaRai)}`}
                      </span>
                    </span>
                    {!p.boundary && (
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                        ยังไม่วาด
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
            {!listed.length && <li className="px-3 py-6 text-center text-sm text-slate-400">ไม่พบแปลง</li>}
          </ul>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="ลบขอบเขตแปลง"
        message={
          <>
            ลบเส้นขอบเขตของ <b>{selected?.name}</b> ออกจากแผนที่? ข้อมูลอื่นของแปลง (พื้นที่ในระบบ กิจกรรม ค่าใช้จ่าย)
            จะไม่ถูกลบ
          </>
        }
        confirmLabel="ลบขอบเขต"
        onConfirm={() => clearSubPlotBoundary(selected!.id)}
        onDone={() => {
          const id = selected!.id;
          setOverrides((o) => ({ ...o, [id]: { boundary: null, boundaryAreaRai: null } }));
          router.refresh();
        }}
      />
    </div>
  );
}

function StatusDot({ status }: { status: PlotStatus }) {
  return (
    <span
      className="inline-block size-2.5 shrink-0 rounded-full ring-1 ring-black/10"
      style={{ backgroundColor: PLOT_STATUS[status].color }}
      aria-hidden
    />
  );
}

function AreaDiff({ recorded, measured }: { recorded: number; measured: number }) {
  if (!recorded) return null;
  const pct = ((measured - recorded) / recorded) * 100;
  if (Math.abs(pct) < 0.5) return null;
  return (
    <span className={clsx("ml-1", Math.abs(pct) >= 5 ? "text-amber-700" : "text-slate-500")}>
      ({pct > 0 ? "+" : ""}
      {pct.toFixed(1)}%)
    </span>
  );
}

const MAP_CSS = `
.gcb-plot-label { background: rgba(15,23,42,.55); border: 0; box-shadow: none; color: #fff; font-size: 11px; font-weight: 600; padding: 1px 5px; border-radius: 4px; }
.gcb-plot-label::before { display: none; }
.gcb-hide-labels .gcb-plot-label { display: none; }
.gcb-vertex { display: block; width: 22px; height: 22px; border-radius: 9999px; background: #facc15; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.5); }
.gcb-vertex.is-first { background: #f97316; }
.gcb-vertex.is-active { background: #ef4444; transform: scale(1.15); }
.gcb-mid { display: block; width: 18px; height: 18px; border-radius: 9999px; background: rgba(255,255,255,.75); border: 2px solid #facc15; }
.gcb-drawing.leaflet-container { cursor: crosshair; }
.leaflet-container { font-family: inherit; }
`;
