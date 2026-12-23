"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { plotHref } from "@/lib/plot-links";
import clsx from "clsx";
import {
  CloudDownload,
  Crosshair,
  Eraser,
  ExternalLink,
  Download,
  Flag,
  History,
  Images,
  Leaf,
  Navigation,
  Ruler,
  Info,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  PencilLine,
  Scan,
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
  addHeightPoint,
  deleteHeightPoint,
  deleteSurvey,
  getPlotSurveys,
  startSurvey,
  type HeightSurvey,
} from "@/app/(app)/map/survey-actions";
import {
  GROWTH_CLASSES,
  GROWTH_COLOR,
  GROWTH_RGB,
  HEIGHT_LABEL,
  NDVI_LABEL,
  emptyBreakdown,
  heightClass,
  interpolateHeights,
  metresPerDegree,
  type ClassBreakdown,
} from "@/lib/growth";
import { GrowthBreakdown, GrowthLegend, MiniBar } from "@/components/map/growth-ui";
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
import { WORK_TYPES, WORK_TYPE_ORDER, circlesAreaRai, workTypeOf } from "@/lib/work-areas";
import type { MapPlot, MapWorkspaceProps, NdviSceneMeta } from "@/components/map/types";
import { DRONE_MAPS } from "@/lib/drone-maps";
import { Modal } from "@/components/ui/modal";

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

type Mode = "view" | "draw" | "survey";
type Layer = "status" | "ndvi" | "height" | "work";

/** Step 60: colour by activity type (ไถผาน 3, ไถผาน 7, เจียนตอ …), same as the plot page */
const workColor = (w: { taskName: string; stageIndex: number }) => WORK_TYPES[workTypeOf(w.taskName, w.stageIndex)].color;

const WORK_RANGES: { days: number; label: string }[] = [
  { days: 1, label: "วันนี้" },
  { days: 7, label: "7 วัน" },
  { days: 30, label: "30 วัน" },
  { days: 120, label: "120 วัน" },
  { days: 365, label: "1 ปี" },
  { days: 36500, label: "ทั้งหมด" },
];

interface NdviTileData {
  bbox: [number, number, number, number];
  width: number;
  height: number;
  png: string;
}
interface NdviStatRow {
  sub_plot_id: string;
  mean_ndvi: number | string | null;
  good_rai: number | string;
  medium_rai: number | string;
  low_rai: number | string;
  bare_rai: number | string;
  other_rai: number | string;
}
interface SceneData {
  tiles: NdviTileData[];
  stats: NdviStatRow[];
}
interface PlotNdvi {
  date: string;
  meanNdvi: number | null;
  rai: ClassBreakdown;
}

const LAYERS: { id: Layer; label: string; short: string }[] = [
  { id: "status", label: "สถานะแปลง", short: "สถานะ" },
  { id: "ndvi", label: "ความเขียว (ดาวเทียม)", short: "NDVI" },
  { id: "height", label: "ความสูงต้น (วัดจริง)", short: "ความสูง" },
  { id: "work", label: "งานที่ทำ (วงกลม)", short: "งาน" },
];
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

/** ISO timestamp → yyyy-mm-dd in Bangkok time */
function bangkokDay(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
/** ISO timestamp → "HH:MM" in Bangkok time */
function bangkokTime(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(11, 16);
}

function readSavedView(): { lat: number; lng: number; zoom: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
    return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Number.isFinite(v.zoom) ? v : null;
  } catch {
    return null;
  }
}

export default function MapWorkspace({
  plots: serverPlots,
  scopeName,
  canEdit,
  ready,
  today,
  growthReady,
  ndviConfigured,
  ndviScenes,
  ndviPlants,
  surveySummary,
  writablePlantIds,
  focusId = null,
  initialLayer = null,
  workItems = [],
  ndviPulls = [],
  ndviPullsReady = false,
}: MapWorkspaceProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Step 41: full-screen map + NDVI pull history
  const [fullscreen, setFullscreen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);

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

  // --- growth layers (step 22) ---
  const [layer, setLayer] = useState<Layer>(
    initialLayer && ["status", "ndvi", "height", "work"].includes(initialLayer) ? (initialLayer as Layer) : "status",
  );
  const [workDays, setWorkDays] = useState(initialLayer === "work" ? 30 : 7);
  const [ndviPick, setNdviPick] = useState<string>("latest");
  const [sceneCache, setSceneCache] = useState<Record<string, SceneData>>({});
  const [ndviBusy, setNdviBusy] = useState<string | null>(null);
  const [ndviVersion, setNdviVersion] = useState(0);
  const [surveys, setSurveys] = useState<HeightSurvey[] | null>(null);
  const [surveysFor, setSurveysFor] = useState<string | null>(null);
  const [shownSurveyId, setShownSurveyId] = useState<string | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [gps, setGps] = useState<{ lng: number; lat: number; acc: number } | null>(null);
  const [pinMode, setPinMode] = useState(false);
  const [pin, setPin] = useState<LngLat | null>(null);
  const [heightInput, setHeightInput] = useState("");
  const [newSurvey, setNewSurvey] = useState<{ date: string; note: string } | null>(null);
  const [confirmDeleteSurvey, setConfirmDeleteSurvey] = useState<HeightSurvey | null>(null);

  const selected = plots.find((p) => p.id === selectedId) ?? null;

  // --- Leaflet objects (created once) ---
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const plotLayerRef = useRef<L.FeatureGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const gpsLayerRef = useRef<L.LayerGroup | null>(null);
  const growthLayerRef = useRef<L.LayerGroup | null>(null);
  const droneLayersRef = useRef<L.ImageOverlay[]>([]);
  const workLayerRef = useRef<L.LayerGroup | null>(null);
  const surveyLayerRef = useRef<L.LayerGroup | null>(null);
  const followedGps = useRef(false);
  const polysRef = useRef(new Map<string, L.Polygon>());

  // Refs so Leaflet event handlers always see the latest React state.
  const modeRef = useRef(mode);
  const pinModeRef = useRef(pinMode);
  pinModeRef.current = pinMode;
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
    // Drone orthophotos sit above the satellite tiles but under growth images and plot outlines.
    map.createPane("drone").style.zIndex = "300";
    const droneOverlays: Record<string, L.Layer> = {};
    droneLayersRef.current = DRONE_MAPS.map((m) => {
      const overlay = L.imageOverlay(m.url, m.bounds, { pane: "drone", interactive: false, opacity: 1 });
      overlay.addTo(map);
      droneOverlays[m.name] = overlay;
      return overlay;
    });
    L.control
      .layers(
        { "ภาพดาวเทียม": satellite, "แผนที่ถนน": streets },
        { ...droneOverlays, "ชื่อสถานที่": labels },
        { position: "topright" },
      )
      .addTo(map);
    L.control.scale({ metric: true, imperial: false, position: "bottomright" }).addTo(map);

    // Growth images sit under the plot outlines so plots stay clickable.
    map.createPane("growth").style.zIndex = "350";
    growthLayerRef.current = L.layerGroup().addTo(map);
    workLayerRef.current = L.layerGroup().addTo(map);
    plotLayerRef.current = L.featureGroup().addTo(map);
    surveyLayerRef.current = L.layerGroup().addTo(map);
    draftLayerRef.current = L.layerGroup().addTo(map);
    gpsLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (modeRef.current === "draw") addPoint([e.latlng.lng, e.latlng.lat]);
      else if (modeRef.current === "survey" && pinModeRef.current) setPin([e.latlng.lng, e.latlng.lat]);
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
    const plotLayer = plotLayerRef.current;
    if (!plotLayer) return;
    plotLayer.clearLayers();
    polysRef.current.clear();
    for (const p of plots) {
      if (!p.boundary) continue;
      if (mode === "draw" && p.id === selectedId) continue; // shown as the editable draft instead
      const { color } = PLOT_STATUS[plotStatus(p.plantingDate, p.lastCutDate, today).status];
      const isSel = p.id === selectedId;
      const growth = layer !== "status" || mode === "survey";
      const poly = L.polygon(openRing(p.boundary).map(toLatLng), {
        color: growth ? (isSel ? "#22d3ee" : "#ffffff") : isSel ? "#ffffff" : color,
        weight: isSel ? 4 : growth ? 1.5 : 2,
        fillColor: color,
        fillOpacity: growth ? 0 : isSel ? 0.45 : 0.28,
      });
      poly.bindTooltip(p.name, { permanent: true, direction: "center", className: "gcb-plot-label" });
      poly.on("click", (e) => {
        if (modeRef.current !== "view") return; // let the click add a point / drop a pin
        L.DomEvent.stopPropagation(e);
        setSelectedId(p.id);
      });
      poly.addTo(plotLayer);
      polysRef.current.set(p.id, poly);
    }
  }, [plots, selectedId, mode, today, layer]);

  // Step 23: opened from a plot page (?focus=<id>) → select that plot and zoom to it once.
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (focusedOnce.current || !focusId) return;
    if (!plots.some((p) => p.id === focusId)) return;
    focusedOnce.current = true;
    setSelectedId(focusId);
    const poly = polysRef.current.get(focusId);
    if (poly && mapRef.current) mapRef.current.fitBounds(poly.getBounds(), { padding: [40, 40], maxZoom: 18 });
  }, [focusId, plots]);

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

  // =====================================================================
  // Growth layer 1: satellite NDVI (stored scenes, fetched on demand)
  // =====================================================================
  const ndviDates = useMemo(() => [...new Set(ndviScenes.map((s) => s.date))].sort().reverse(), [ndviScenes]);
  const visibleScenes = useMemo(() => {
    const byPlant = new Map<string, NdviSceneMeta>();
    for (const s of [...ndviScenes].sort((a, b) => (a.date < b.date ? 1 : -1))) {
      if (ndviPick === "latest") {
        if (!byPlant.has(s.plantId)) byPlant.set(s.plantId, s);
      } else if (s.date === ndviPick) byPlant.set(s.plantId, s);
    }
    return [...byPlant.values()];
  }, [ndviScenes, ndviPick]);

  useEffect(() => {
    if (layer !== "ndvi") return;
    const missing = visibleScenes.filter((s) => !sceneCache[s.id]);
    if (!missing.length) return;
    let cancelled = false;
    Promise.all(
      missing.map(async (s) => {
        const res = await fetch(`/api/ndvi/scene?id=${s.id}&v=${ndviVersion}`);
        const json = await res.json();
        if (!json.ok) throw new Error(json.error);
        return [s.id, { tiles: json.scene.tiles ?? [], stats: json.stats ?? [] }] as const;
      }),
    )
      .then((rows) => {
        if (!cancelled) setSceneCache((c) => ({ ...c, ...Object.fromEntries(rows) }));
      })
      .catch((e) => !cancelled && setError(`โหลดภาพ NDVI ไม่สำเร็จ: ${e.message}`));
    return () => {
      cancelled = true;
    };
  }, [layer, visibleScenes, sceneCache, ndviVersion]);

  const ndviByPlot = useMemo(() => {
    const m = new Map<string, PlotNdvi>();
    for (const s of visibleScenes) {
      for (const r of sceneCache[s.id]?.stats ?? []) {
        m.set(r.sub_plot_id, {
          date: s.date,
          meanNdvi: r.mean_ndvi == null ? null : Number(r.mean_ndvi),
          rai: {
            good: Number(r.good_rai),
            medium: Number(r.medium_rai),
            low: Number(r.low_rai),
            bare: Number(r.bare_rai),
            other: Number(r.other_rai),
          },
        });
      }
    }
    return m;
  }, [visibleScenes, sceneCache]);

  const scopeNdvi = useMemo(() => {
    const b = emptyBreakdown();
    for (const p of plots) {
      const n = ndviByPlot.get(p.id);
      if (n) for (const c of GROWTH_CLASSES) b[c] += n.rai[c];
    }
    return b;
  }, [plots, ndviByPlot]);

  // =====================================================================
  // Growth layer 2: field height surveys of the selected plot
  // =====================================================================
  const loadSurveys = useCallback(async (subPlotId: string, keepShown?: string | null) => {
    const res = await getPlotSurveys(subPlotId);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSurveys(res.surveys);
    setSurveysFor(subPlotId);
    setShownSurveyId(keepShown ?? res.surveys[0]?.id ?? null);
  }, []);

  useEffect(() => {
    if (layer !== "height" || !selectedId || surveysFor === selectedId || !growthReady) return;
    setSurveys(null);
    void loadSurveys(selectedId);
  }, [layer, selectedId, surveysFor, loadSurveys, growthReady]);

  const plotSurveys = useMemo(
    () => (surveysFor === selectedId && surveys ? surveys : []),
    [surveys, surveysFor, selectedId],
  );
  const shownSurvey =
    plotSurveys.find((s) => s.id === (mode === "survey" ? recordingId : shownSurveyId)) ?? null;
  const plotArea = selected ? (selected.boundaryAreaRai ?? selected.areaRai) : 0;

  const grid = useMemo(
    () =>
      selected?.boundary && shownSurvey?.points.length
        ? interpolateHeights(selected.boundary, shownSurvey.points, plotArea)
        : null,
    [selected?.boundary, shownSurvey, plotArea],
  );

  const roundSummaries = useMemo(
    () =>
      selected?.boundary
        ? plotSurveys.map((s) => ({
            survey: s,
            grid: s.points.length ? interpolateHeights(selected.boundary!, s.points, plotArea) : null,
          }))
        : [],
    [plotSurveys, selected?.boundary, plotArea],
  );

  // =====================================================================
  // Step 27: worked areas (circles drawn with each activity)
  // =====================================================================
  const plotById = useMemo(() => new Map(plots.map((p) => [p.id, p])), [plots]);
  const shownWork = useMemo(() => {
    const from = new Date(Date.parse(`${today}T00:00:00Z`) - (workDays - 1) * 86_400_000).toISOString().slice(0, 10);
    return workItems
      .filter((w) => plotById.has(w.subPlotId) && (w.date ?? "") >= from && (w.date ?? "") <= today)
      .filter((w) => !selectedId || w.subPlotId === selectedId)
      .sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? 1 : -1));
  }, [workItems, plotById, workDays, today, selectedId]);
  // Step 60: legend lists only the activity types on the map now (all of them when nothing is drawn)
  const shownWorkTypes = useMemo(() => {
    const on = new Set(shownWork.map((w) => workTypeOf(w.taskName, w.stageIndex)));
    return on.size ? WORK_TYPE_ORDER.filter((t) => on.has(t)) : WORK_TYPE_ORDER;
  }, [shownWork]);

  useEffect(() => {
    const wl = workLayerRef.current;
    if (!wl) return;
    wl.clearLayers();
    if (layer !== "work") return;
    for (const w of shownWork) {
      const color = workColor(w);
      const plotName = plotById.get(w.subPlotId)?.name ?? "";
      for (const c of w.circles) {
        const style = { color, weight: 2, fillColor: color, fillOpacity: 0.35, pane: "growth" };
        (c.pts ? L.polygon(c.pts.map(([lng, lat]) => [lat, lng] as L.LatLngTuple), style) : L.circle([c.lat, c.lng], { ...style, radius: c.r }))
          // step 48c: date always visible, so you can see which part was worked on which day
          .bindTooltip(w.date ? formatThaiShortDate(w.date) : "ไม่มีวันที่", { permanent: true, direction: "center", className: "gcb-plot-label" })
          .bindPopup(
            `${w.date ? formatThaiShortDate(w.date) : ""} · ${w.taskName} · ${plotName}${w.report ? ` · รายงานโดย ${w.report.reporter || "-"}` : ""}`,
          )
          .addTo(wl);
      }
    }
  }, [layer, shownWork, plotById]);

  function zoomToWork(w: (typeof workItems)[number]) {
    const map = mapRef.current;
    if (!map || !w.circles.length) return;
    const fg = L.featureGroup(
      w.circles.map((c) => (c.pts ? L.polygon(c.pts.map(([lng, lat]) => [lat, lng] as L.LatLngTuple)) : L.circle([c.lat, c.lng], { radius: c.r }))),
    );
    map.fitBounds(fg.getBounds(), { padding: [40, 40], maxZoom: 18 });
  }

  // Draw the active growth layer (NDVI tiles or the interpolated height grid + sample points).
  useEffect(() => {
    const g = growthLayerRef.current;
    const sv = surveyLayerRef.current;
    if (!g || !sv) return;
    g.clearLayers();
    sv.clearLayers();

    if (layer === "ndvi") {
      for (const s of visibleScenes) {
        for (const t of sceneCache[s.id]?.tiles ?? []) {
          const [w, so, e, n] = t.bbox;
          L.imageOverlay(`data:image/png;base64,${t.png}`, [[so, w], [n, e]], {
            pane: "growth",
            className: "gcb-pixelated",
            opacity: 0.9,
          }).addTo(g);
        }
      }
      return;
    }

    if (layer !== "height" && mode !== "survey") return;
    if (grid) {
      const canvas = document.createElement("canvas");
      canvas.width = grid.cols;
      canvas.height = grid.rows;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const img = ctx.createImageData(grid.cols, grid.rows);
        grid.cells.forEach((k, i) => {
          if (k < 0) return;
          const [r, gg, b] = GROWTH_RGB[GROWTH_CLASSES[k]];
          img.data.set([r, gg, b, 235], i * 4);
        });
        ctx.putImageData(img, 0, 0);
        const [w, so, e, n] = grid.bbox;
        L.imageOverlay(canvas.toDataURL(), [[so, w], [n, e]], { pane: "growth", className: "gcb-pixelated" }).addTo(g);
      }
    }
    for (const p of shownSurvey?.points ?? []) {
      L.circleMarker([p.lat, p.lng], {
        radius: 6,
        color: "#0f172a",
        weight: 1.5,
        fillColor: GROWTH_COLOR[heightClass(p.heightM)],
        fillOpacity: 1,
        bubblingMouseEvents: true,
      })
        .bindTooltip(`${p.heightM.toFixed(2)} ม.${p.source === "pin" ? " (ปักหมุด)" : ""}`, { direction: "top" })
        .addTo(sv);
    }
    if (mode === "survey" && pin) {
      L.circleMarker([pin[1], pin[0]], { radius: 9, color: "#fff", weight: 3, fillColor: "#a855f7", fillOpacity: 1 })
        .bindTooltip("จุดที่ปักหมุด", { permanent: true, direction: "top" })
        .addTo(sv);
    }
  }, [layer, mode, visibleScenes, sceneCache, grid, shownSurvey, pin]);

  // Live GPS while recording a survey.
  useEffect(() => {
    if (mode !== "survey") return;
    if (!("geolocation" in navigator)) {
      setError("อุปกรณ์นี้ไม่รองรับ GPS ใช้โหมดปักหมุดเองแทน");
      return;
    }
    followedGps.current = false;
    const id = navigator.geolocation.watchPosition(
      (pos) => setGps({ lng: pos.coords.longitude, lat: pos.coords.latitude, acc: pos.coords.accuracy }),
      () => setError("ยังหาตำแหน่ง GPS ไม่ได้ กรุณาอนุญาตให้เว็บใช้ตำแหน่ง หรือใช้โหมดปักหมุดเอง"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [mode]);

  useEffect(() => {
    const layerGps = gpsLayerRef.current;
    if (!layerGps || mode !== "survey" || !gps) return;
    layerGps.clearLayers();
    L.circle([gps.lat, gps.lng], { radius: gps.acc, color: "#2563eb", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(layerGps);
    L.circleMarker([gps.lat, gps.lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1, interactive: false }).addTo(layerGps);
    if (!followedGps.current && mapRef.current) {
      followedGps.current = true;
      mapRef.current.setView([gps.lat, gps.lng], Math.max(mapRef.current.getZoom(), 18));
    }
  }, [gps, mode]);

  const recordLoc = useMemo<LngLat | null>(
    () => (pinMode ? pin : gps ? [gps.lng, gps.lat] : null),
    [pinMode, pin, gps],
  );
  const lastPoint = shownSurvey?.points[shownSurvey.points.length - 1] ?? null;
  const distFromLast = useMemo(() => {
    if (!recordLoc || !lastPoint) return null;
    const { mx, my } = metresPerDegree(recordLoc[1]);
    return Math.hypot((recordLoc[0] - lastPoint.lng) * mx, (recordLoc[1] - lastPoint.lat) * my);
  }, [recordLoc, lastPoint]);
  const locInside =
    recordLoc && selected?.boundary ? pointInRing(recordLoc, openRing(selected.boundary)) : null;

  const canSurvey = !!selected && writablePlantIds.includes(selected.plantId) && !!selected.boundary && growthReady;

  function beginSurvey() {
    if (!selected || !newSurvey) return;
    const id = selected.id;
    setError(null);
    startTransition(async () => {
      const res = await startSurvey({ subPlotId: id, surveyDate: newSurvey.date, note: newSurvey.note });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await loadSurveys(id, res.id);
      setNewSurvey(null);
      setRecordingId(res.id);
      setPin(null);
      setPinMode(false);
      setHeightInput("");
      setMode("survey");
    });
  }

  function recordPoint() {
    if (!recordingId || !recordLoc) return;
    const h = Number(heightInput.replace(",", "."));
    if (!heightInput.trim() || !Number.isFinite(h) || h < 0 || h > 8) {
      setError("กรุณาใส่ความสูงเป็นเมตร (0–8) เช่น 1.6");
      return;
    }
    const surveyId = recordingId;
    const loc = recordLoc;
    const source = pinMode ? "pin" : "gps";
    const accuracyM = pinMode ? null : (gps?.acc ?? null);
    setError(null);
    startTransition(async () => {
      const res = await addHeightPoint({ surveyId, lng: loc[0], lat: loc[1], heightM: h, accuracyM, source });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSurveys((list) =>
        (list ?? []).map((s) =>
          s.id === surveyId
            ? {
                ...s,
                points: [
                  ...s.points,
                  { id: res.id, lng: loc[0], lat: loc[1], heightM: h, accuracyM, source, createdAt: res.createdAt },
                ],
              }
            : s,
        ),
      );
      setHeightInput("");
      setPin(null);
    });
  }

  function undoPoint() {
    if (!lastPoint || !recordingId) return;
    const surveyId = recordingId;
    const pid = lastPoint.id;
    startTransition(async () => {
      const res = await deleteHeightPoint(pid);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSurveys((list) =>
        (list ?? []).map((s) => (s.id === surveyId ? { ...s, points: s.points.filter((p) => p.id !== pid) } : s)),
      );
    });
  }

  function finishSurvey() {
    setShownSurveyId(recordingId);
    setRecordingId(null);
    setMode("view");
    setPin(null);
    setPinMode(false);
    gpsLayerRef.current?.clearLayers();
    setNotice(`บันทึกรอบสำรวจแล้ว ${shownSurvey?.points.length ?? 0} จุด`);
    router.refresh();
  }

  async function refreshNdvi() {
    const msgs: string[] = [];
    setError(null);
    setNotice(null);
    for (const p of ndviPlants) {
      setNdviBusy(`กำลังดึงภาพดาวเทียม ${p.name}… (อาจใช้เวลาถึง 1 นาที)`);
      try {
        const res = await fetch("/api/ndvi/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plantId: p.id }),
        });
        const json = await res.json().catch(() => ({ ok: false, error: `ผิดพลาด (${res.status})` }));
        if (!json.ok) msgs.push(`${p.name}: ${json.error}`);
        else if (json.skipped) msgs.push(`${p.name}: ${json.message}`);
        else
          msgs.push(
            `${p.name}: ได้ภาพวันที่ ${formatThaiShortDate(json.date)} (ไม่มีเมฆ ${Math.round(json.validRatio * 100)}%)` +
              (json.snapshotUrl ? " · เก็บไฟล์ภาพแล้ว ดูได้ที่ “ประวัติการดึง”" : "") +
              (json.pullNote ? ` · ${json.pullNote}` : ""),
          );
      } catch (e) {
        msgs.push(`${p.name}: ${e instanceof Error ? e.message : "ผิดพลาด"}`);
      }
    }
    setNdviBusy(null);
    setSceneCache({});
    setNdviVersion((v) => v + 1);
    setNdviPick("latest");
    setNotice(msgs.join(" · "));
    router.refresh();
  }

  useEffect(() => {
    const map = mapRef.current;
    const t = window.setTimeout(() => map?.invalidateSize(), 60);
    if (!fullscreen) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
      return () => window.clearTimeout(t);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onChange);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onChange);
      document.body.style.overflow = overflow;
    };
  }, [fullscreen]);

  const lastPullByScene = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of ndviPulls) {
      const key = p.sceneDate;
      if (!m.has(key) || p.pulledAt > (m.get(key) as string)) m.set(key, p.pulledAt);
    }
    return m;
  }, [ndviPulls]);
  const plantNameById = useMemo(() => new Map(plots.map((p) => [p.plantId, p.plantName])), [plots]);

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
    if (mode !== "view") return;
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

  /**
   * Full screen: the real browser full screen where it exists (desktop, Android),
   * otherwise (iPhone, installed app) the map frame simply covers the whole window.
   */
  function toggleFullscreen() {
    const el = frameRef.current;
    if (!el) return;
    if (!fullscreen) {
      setFullscreen(true);
      el.requestFullscreen?.().catch(() => undefined);
    } else {
      setFullscreen(false);
    }
  }

  /** Zoom to a drone map and switch it on if it was hidden in the layer switcher. */
  function showDroneMap(i: number) {
    const map = mapRef.current;
    const overlay = droneLayersRef.current[i];
    if (!map || !overlay) return;
    if (!map.hasLayer(overlay)) overlay.addTo(map);
    map.fitBounds(overlay.getBounds(), { padding: [8, 8] });
  }

  const selStatus = selected ? plotStatus(selected.plantingDate, selected.lastCutDate, today) : null;

  return (
    <div className="space-y-4">
      <style>{MAP_CSS}</style>

      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="ประวัติการดึงภาพความเขียว (NDVI)"
        description="ทุกครั้งที่กด “ดึงภาพล่าสุด” ระบบจะบันทึกวันที่ดึงและเก็บไฟล์ภาพไว้"
        size="lg"
      >
        {ndviPulls.length === 0 ? (
          <p className="text-sm text-slate-500">ยังไม่มีการดึงภาพ</p>
        ) : (
          <div className="max-h-[60dvh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">ดึงเมื่อ</th>
                  <th className="py-2 pr-3 font-medium">ภาพดาวเทียมวันที่</th>
                  <th className="py-2 pr-3 font-medium">Source</th>
                  <th className="py-2 pr-3 text-right font-medium">NDVI เฉลี่ย</th>
                  <th className="py-2 pr-3 text-right font-medium">แปลง</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ndviPulls.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {formatThaiShortDate(bangkokDay(p.pulledAt))} {bangkokTime(p.pulledAt)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatThaiShortDate(p.sceneDate)}</td>
                    <td className="py-2 pr-3">{plantNameById.get(p.plantId) ?? ""}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{p.meanNdvi == null ? "–" : p.meanNdvi.toFixed(2)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{p.plots || "–"}</td>
                    <td className="py-2">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setNdviPick(p.sceneDate);
                            setHistoryOpen(false);
                          }}
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          ดูบนแผนที่
                        </button>
                        {(p.snapshotUrl || p.sceneId) && (
                          <a
                            href={p.snapshotUrl ?? `/api/ndvi/snapshot?scene=${p.sceneId}`}
                            target="_blank"
                            rel="noreferrer"
                            download
                            title={p.snapshotUrl ? "ไฟล์ภาพที่เก็บไว้ตอนดึง" : "สร้างไฟล์ภาพจากข้อมูลที่เก็บไว้"}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs text-emerald-800 hover:bg-emerald-100"
                          >
                            <Download className="size-3.5" aria-hidden />
                            ไฟล์ภาพ
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-3">
          {/* Selected plot / drawing toolbar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            {mode === "survey" && selected ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-700">
                    กำลังวัดความสูง <b>{selected.name}</b> · {shownSurvey?.points.length ?? 0} จุด
                  </p>
                  <p className="text-xs text-slate-500">
                    {pinMode
                      ? pin
                        ? "ปักหมุดแล้ว"
                        : "แตะบนแผนที่เพื่อปักหมุด"
                      : gps
                        ? `GPS แม่นยำ ±${Math.round(gps.acc)} ม.`
                        : "กำลังหา GPS…"}
                    {distFromLast !== null && ` · ห่างจุดล่าสุด ${Math.round(distFromLast)} ม.`}
                  </p>
                </div>
                {!pinMode && gps && gps.acc > 15 && (
                  <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                    GPS ยังไม่แม่น (±{Math.round(gps.acc)} ม.) รอสักครู่ หรือออกไปที่โล่ง
                  </p>
                )}
                {locInside === false && (
                  <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">ตำแหน่งนี้อยู่นอกขอบแปลง</p>
                )}
                <div className="flex items-stretch gap-2">
                  <label className="relative flex-1">
                    <span className="sr-only">ความสูง (เมตร)</span>
                    <input
                      inputMode="decimal"
                      value={heightInput}
                      onChange={(e) => setHeightInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && recordPoint()}
                      placeholder="ความสูง เช่น 1.60"
                      className={clsx(inputClass, "h-12 pr-10 text-lg")}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      ม.
                    </span>
                  </label>
                  <Button onClick={recordPoint} pending={pending} disabled={!recordLoc} className="h-12 px-5">
                    <Flag className="size-4" aria-hidden />
                    บันทึกจุด
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={pinMode ? "primary" : "secondary"}
                    onClick={() => {
                      setPinMode(!pinMode);
                      setPin(null);
                    }}
                  >
                    <MapPin className="size-4" aria-hidden />
                    {pinMode ? "กำลังใช้ปักหมุดเอง" : "ปักหมุดเอง"}
                  </Button>
                  {!pinMode && gps && (
                    <Button variant="secondary" onClick={() => mapRef.current?.setView([gps.lat, gps.lng], 18)}>
                      <Navigation className="size-4" aria-hidden />
                      ไปที่ฉัน
                    </Button>
                  )}
                  <Button variant="secondary" onClick={undoPoint} disabled={!lastPoint || pending}>
                    <Undo2 className="size-4" aria-hidden />
                    ลบจุดล่าสุด
                  </Button>
                  <Button variant="secondary" onClick={finishSurvey} className="ml-auto">
                    <Save className="size-4" aria-hidden />
                    เสร็จสิ้น
                  </Button>
                </div>
                <p className="text-xs text-slate-500">
                  เดินวัดทุก 20–30 ม. ให้ทั่วแปลง (ประมาณ 20–40 จุด) ทุกจุดบันทึกทันที ปิดหน้านี้กลางคันได้ ข้อมูลไม่หาย
                </p>
              </div>
            ) : mode === "draw" && selected ? (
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
                  <Link
                    href={plotHref(selected.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-emerald-400 hover:text-emerald-800"
                  >
                    <Info className="size-4" aria-hidden />
                    รายละเอียดแปลง
                  </Link>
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

          {/* Layer switch */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
              {LAYERS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLayer(l.id)}
                  disabled={mode !== "view"}
                  className={clsx(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition disabled:opacity-60",
                    layer === l.id ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  <span className="sm:hidden">{l.short}</span>
                  <span className="hidden sm:inline">{l.label}</span>
                </button>
              ))}
            </div>
            {layer === "ndvi" && ndviDates.length > 0 && (
              <select
                value={ndviPick}
                onChange={(e) => setNdviPick(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 shadow-sm outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                aria-label="วันที่ของภาพ"
              >
                <option value="latest">ภาพล่าสุด</option>
                {ndviDates.map((d) => (
                  <option key={d} value={d}>
                    ภาพวันที่ {formatThaiShortDate(d)}
                    {lastPullByScene.has(d) ? ` · ดึง ${formatThaiShortDate(bangkokDay(lastPullByScene.get(d) as string))}` : ""}
                  </option>
                ))}
              </select>
            )}
            {layer === "ndvi" && ndviPullsReady && (
              <Button variant="secondary" onClick={() => setHistoryOpen(true)} className="py-1.5" title="ดูวันที่ดึงภาพและไฟล์ภาพแต่ละครั้ง">
                <History className="size-4" aria-hidden />
                ประวัติการดึง ({ndviPulls.length})
              </Button>
            )}
            {layer === "ndvi" && canEdit && growthReady && (
              <Button
                variant="secondary"
                onClick={refreshNdvi}
                pending={!!ndviBusy}
                disabled={!ndviConfigured || !ndviPlants.length}
                title={!ndviConfigured ? "ยังไม่ได้ตั้งค่าบัญชี Copernicus" : "ดึงภาพดาวเทียมล่าสุด"}
                className="py-1.5"
              >
                <CloudDownload className="size-4" aria-hidden />
                ดึงภาพล่าสุด
              </Button>
            )}
          </div>
          {ndviBusy && <p className="text-sm text-slate-600">{ndviBusy}</p>}

          {/* Map */}
          <div
            ref={frameRef}
            className={clsx(
              "relative isolate overflow-hidden bg-slate-800",
              fullscreen ? "gcb-map-fs fixed inset-0 z-[2000]" : "z-0 rounded-2xl border border-slate-200 shadow-sm",
            )}
          >
            <div
              ref={divRef}
              // Static className: Leaflet adds its own classes to this element, React must not overwrite them.
              className="h-[62dvh] min-h-[420px] w-full bg-slate-800 lg:h-[calc(100dvh-300px)]"
            />
            <button
              type="button"
              onClick={toggleFullscreen}
              title={fullscreen ? "ออกจากเต็มจอ (Esc)" : "ขยายแผนที่เต็มจอ"}
              aria-pressed={fullscreen}
              className="absolute left-[10px] top-[84px] z-[1000] grid size-[34px] place-items-center rounded-md border-2 border-black/20 bg-white text-slate-700 hover:bg-slate-50"
            >
              {fullscreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            </button>
            <button
              type="button"
              onClick={fitAll}
              title="ซูมให้เห็นทุกแปลง"
              className="absolute left-[10px] top-[124px] z-[1000] grid size-[34px] place-items-center rounded-md border-2 border-black/20 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Scan className="size-4" aria-hidden />
            </button>
            {DRONE_MAPS.map((m, i) => (
              <div key={m.id} className="absolute left-[10px] z-[1000] flex flex-col gap-1" style={{ top: 164 + i * 80 }}>
                <button
                  type="button"
                  onClick={() => showDroneMap(i)}
                  title={`ดู${m.name}ทั้งผืน`}
                  className="grid size-[34px] place-items-center rounded-md border-2 border-black/20 bg-white text-slate-700 hover:bg-slate-50"
                >
                  <Images className="size-4" aria-hidden />
                </button>
                <a
                  href={m.originalUrl}
                  target="_blank"
                  rel="noreferrer"
                  title={`เปิด${m.name} (ภาพต้นฉบับ) เต็มจอ`}
                  className="grid size-[34px] place-items-center rounded-md border-2 border-black/20 bg-white text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="size-4" aria-hidden />
                </a>
              </div>
            ))}
            <div className="pointer-events-none absolute bottom-7 left-2 z-[1000] flex max-w-[calc(100%-120px)] flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-700 shadow">
              {layer === "work" ? (
                shownWorkTypes.map((t) => (
                  <span key={t} className="flex items-center gap-1">
                    <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: WORK_TYPES[t].color }} aria-hidden />
                    {WORK_TYPES[t].label}
                  </span>
                ))
              ) : layer === "ndvi" ? (
                <GrowthLegend labels={NDVI_LABEL} />
              ) : layer === "height" || mode === "survey" ? (
                <GrowthLegend labels={HEIGHT_LABEL} />
              ) : (
                (Object.keys(PLOT_STATUS) as PlotStatus[]).map((s) => (
                  <span key={s} className="flex items-center gap-1" title={PLOT_STATUS[s].hint}>
                    <StatusDot status={s} />
                    {PLOT_STATUS[s].label}
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Step 27: worked areas */}
          {layer === "work" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">
                  งานที่ทำ{selected ? ` · ${selected.name}` : ` · ${scopeName}`}
                </h2>
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-sm">
                  {WORK_RANGES.map((r) => (
                    <button
                      key={r.days}
                      type="button"
                      onClick={() => setWorkDays(r.days)}
                      className={clsx(
                        "rounded-md px-2.5 py-1",
                        workDays === r.days ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100",
                      )}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              {!shownWork.length ? (
                <p className="mt-2 text-sm text-slate-600">
                  ยังไม่มีงานที่วาดวงกลมไว้ในช่วงนี้ · วาดได้ตอนบันทึกกิจกรรม กดปุ่ม “วาดพื้นที่ที่ทำบนแผนที่” ใต้ชื่อแปลง
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {shownWork.map((w) => {
                    const p = plotById.get(w.subPlotId);
                    const rai = circlesAreaRai(w.circles, p?.boundary ?? null);
                    return (
                      <li key={w.id}>
                        <button
                          type="button"
                          onClick={() => zoomToWork(w)}
                          className="flex w-full items-center gap-2 py-2 text-left hover:bg-slate-50"
                        >
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: workColor(w) }}
                            aria-hidden
                          />
                          <span className="w-20 shrink-0 tabular-nums text-slate-500">
                            {w.date ? formatThaiShortDate(w.date) : "–"}
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            <b className="font-medium text-slate-900">{w.taskName}</b> · {p?.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-slate-600">≈ {formatRai(rai)} ไร่</span>
                        </button>
                        {w.report && (
                          <a href={`/report/tasks?date=${w.report.date}`} className="mb-1.5 ml-[18px] inline-block text-xs text-violet-700 underline">
                            รายงานผลโดย {w.report.reporter || "-"} · ดูรายงาน/PDF
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* Growth details */}
          {layer === "ndvi" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <Leaf className="size-4 text-emerald-700" aria-hidden />
                ความเขียวจากดาวเทียม (NDVI) · {selected ? selected.name : scopeName}
              </h2>
              {!growthReady ? (
                <p className="mt-2 text-sm text-amber-800">ยังไม่ได้รันไฟล์ SQL ของ step 22 (step22-growth.sql) ใน Supabase</p>
              ) : !ndviScenes.length ? (
                <p className="mt-2 text-sm text-slate-600">
                  {!ndviConfigured
                    ? "ยังไม่ได้เชื่อมบัญชี Copernicus (ฟรี) ดูวิธีตั้งค่าในคู่มือ step 22"
                    : canEdit
                      ? "ยังไม่มีภาพ กด “ดึงภาพล่าสุด” ด้านบน"
                      : "ยังไม่มีภาพ ให้ผู้บริหารหรือแอดมินกด “ดึงภาพล่าสุด”"}
                </p>
              ) : selected ? (
                ndviByPlot.get(selected.id) ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm text-slate-600">
                      ภาพ Sentinel-2 วันที่ {formatThaiShortDate(ndviByPlot.get(selected.id)!.date)} · NDVI เฉลี่ย{" "}
                      <b>{ndviByPlot.get(selected.id)!.meanNdvi?.toFixed(2) ?? "—"}</b>
                    </p>
                    <GrowthBreakdown breakdown={ndviByPlot.get(selected.id)!.rai} labels={NDVI_LABEL} />
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-600">
                    ยังไม่มีค่าของแปลงนี้ในภาพที่เลือก (ต้องวาดขอบเขตก่อน แล้วกดดึงภาพใหม่)
                  </p>
                )
              ) : (
                <div className="mt-3 space-y-2">
                  <p className="text-sm text-slate-600">
                    {visibleScenes
                      .map((s) => {
                        const name = ndviPlants.find((p) => p.id === s.plantId)?.name ?? "";
                        return `${name} ${formatThaiShortDate(s.date)}${s.validRatio !== null ? ` (ไม่มีเมฆ ${Math.round(s.validRatio * 100)}%)` : ""}`;
                      })
                      .join(" · ")}
                  </p>
                  <GrowthBreakdown breakdown={scopeNdvi} labels={NDVI_LABEL} />
                </div>
              )}
              <p className="mt-3 text-xs text-slate-400">
                ภาพดาวเทียมละเอียด 10×10 ม. ผ่านทุก ~5 วัน แปลงที่เพิ่งตัดจะเป็นสีแดงตามปกติ ช่องสีเทาคือมีเมฆบัง
              </p>
            </section>
          )}

          {layer === "height" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                  <Ruler className="size-4 text-emerald-700" aria-hidden />
                  ความสูงต้นจากการวัดจริง{selected ? ` · ${selected.name}` : ""}
                </h2>
                {canSurvey && mode === "view" && !newSurvey && (
                  <Button onClick={() => setNewSurvey({ date: today, note: "" })} className="py-1.5">
                    <Flag className="size-4" aria-hidden />
                    เริ่มวัดรอบใหม่
                  </Button>
                )}
              </div>
              {!growthReady ? (
                <p className="mt-2 text-sm text-amber-800">ยังไม่ได้รันไฟล์ SQL ของ step 22 (step22-growth.sql) ใน Supabase</p>
              ) : !selected ? (
                <p className="mt-2 text-sm text-slate-600">เลือกแปลงบนแผนที่หรือในรายการ เพื่อดูผลวัดหรือเริ่มวัดรอบใหม่</p>
              ) : !selected.boundary ? (
                <p className="mt-2 text-sm text-slate-600">ต้องวาดขอบเขตแปลงนี้ก่อน จึงจะวัดความสูงได้</p>
              ) : (
                <div className="mt-3 space-y-4">
                  {newSurvey && (
                    <div className="flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
                      <label className="text-sm">
                        <span className="mb-1 block text-slate-600">วันที่วัด</span>
                        <input
                          type="date"
                          value={newSurvey.date}
                          onChange={(e) => setNewSurvey({ ...newSurvey, date: e.target.value })}
                          className="h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm shadow-sm outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                        />
                      </label>
                      <label className="min-w-40 flex-1 text-sm">
                        <span className="mb-1 block text-slate-600">หมายเหตุ (ถ้ามี)</span>
                        <input
                          value={newSurvey.note}
                          onChange={(e) => setNewSurvey({ ...newSurvey, note: e.target.value })}
                          placeholder="เช่น รอบ 3 หลังตัด"
                          className={inputClass}
                        />
                      </label>
                      <Button variant="ghost" onClick={() => setNewSurvey(null)}>
                        ยกเลิก
                      </Button>
                      <Button onClick={beginSurvey} pending={pending}>
                        เริ่มเดินวัด
                      </Button>
                    </div>
                  )}
                  {surveys === null && surveysFor !== selected.id ? (
                    <p className="text-sm text-slate-500">กำลังโหลด…</p>
                  ) : !plotSurveys.length ? (
                    <p className="text-sm text-slate-600">
                      ยังไม่เคยวัดแปลงนี้{canSurvey ? " กด “เริ่มวัดรอบใหม่” แล้วเดินวัดทุก 20–30 ม." : ""}
                    </p>
                  ) : (
                    <>
                      {grid && shownSurvey && (
                        <div className="space-y-2">
                          <p className="text-sm text-slate-600">
                            รอบวันที่ {formatThaiShortDate(shownSurvey.surveyDate)} · {shownSurvey.points.length} จุด ·
                            สูงเฉลี่ย <b>{grid.meanHeight?.toFixed(2) ?? "—"} ม.</b>
                          </p>
                          <GrowthBreakdown breakdown={grid.rai} labels={HEIGHT_LABEL} />
                        </div>
                      )}
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[520px] text-sm">
                          <thead className="text-left text-xs text-slate-500">
                            <tr>
                              <th className="py-1.5 pr-2 font-medium">รอบวันที่</th>
                              <th className="px-2 font-medium">จุด</th>
                              <th className="px-2 font-medium">สูงเฉลี่ย</th>
                              {GROWTH_CLASSES.slice(0, 4).map((c) => (
                                <th key={c} className="px-2 text-right font-medium">
                                  <span className="inline-flex items-center gap-1">
                                    <span className="size-2 rounded-sm" style={{ backgroundColor: GROWTH_COLOR[c] }} />
                                    {HEIGHT_LABEL[c].split(" (")[0]}
                                  </span>
                                </th>
                              ))}
                              <th />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {roundSummaries.map(({ survey, grid: g }) => {
                              const total = g ? GROWTH_CLASSES.reduce((s, c) => s + g.rai[c], 0) : 0;
                              return (
                                <tr
                                  key={survey.id}
                                  onClick={() => setShownSurveyId(survey.id)}
                                  className={clsx(
                                    "cursor-pointer hover:bg-slate-50",
                                    survey.id === shownSurvey?.id && "bg-emerald-50",
                                  )}
                                >
                                  <td className="py-2 pr-2">
                                    {formatThaiShortDate(survey.surveyDate)}
                                    {survey.note && <span className="block text-xs text-slate-500">{survey.note}</span>}
                                  </td>
                                  <td className="px-2 tabular-nums">{survey.points.length}</td>
                                  <td className="px-2 tabular-nums">{g?.meanHeight != null ? `${g.meanHeight.toFixed(2)} ม.` : "—"}</td>
                                  {GROWTH_CLASSES.slice(0, 4).map((c) => (
                                    <td key={c} className="px-2 text-right tabular-nums">
                                      {g && total ? `${((g.rai[c] / total) * 100).toFixed(0)}%` : "—"}
                                    </td>
                                  ))}
                                  <td className="pl-2 text-right">
                                    {(canEdit || writablePlantIds.includes(survey.plantId)) && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmDeleteSurvey(survey);
                                        }}
                                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                        title="ลบรอบนี้"
                                      >
                                        <Trash2 className="size-4" aria-hidden />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {canSurvey && shownSurvey && (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setRecordingId(shownSurvey.id);
                            setPin(null);
                            setPinMode(false);
                            setMode("survey");
                          }}
                        >
                          <Flag className="size-4" aria-hidden />
                          วัดเพิ่มในรอบ {formatThaiShortDate(shownSurvey.surveyDate)}
                        </Button>
                      )}
                    </>
                  )}
                  <p className="text-xs text-slate-400">
                    คำนวณสีทุกช่อง 5×5 ม. จากจุดวัดใกล้เคียง (IDW) ช่องที่ห่างจุดวัดเกิน 50 ม. เป็นสีเทา “ไม่ได้ประเมิน”
                  </p>
                </div>
              )}
            </section>
          )}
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
                    disabled={mode !== "view"}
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
                        {layer === "ndvi" && ndviByPlot.get(p.id)?.meanNdvi != null &&
                          ` · NDVI ${ndviByPlot.get(p.id)!.meanNdvi!.toFixed(2)}`}
                        {layer === "height" &&
                          (surveySummary[p.id]
                            ? ` · วัด ${surveySummary[p.id].rounds} รอบ ล่าสุด ${formatThaiShortDate(surveySummary[p.id].lastDate)}`
                            : " · ยังไม่เคยวัด")}
                      </span>
                      {layer === "ndvi" && ndviByPlot.get(p.id) && (
                        <MiniBar breakdown={ndviByPlot.get(p.id)!.rai} className="mt-1 h-1.5" />
                      )}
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
        open={!!confirmDeleteSurvey}
        onClose={() => setConfirmDeleteSurvey(null)}
        title="ลบรอบสำรวจ"
        message={
          <>
            ลบรอบวัดวันที่ <b>{confirmDeleteSurvey ? formatThaiShortDate(confirmDeleteSurvey.surveyDate) : ""}</b> และจุดวัดทั้งหมด{" "}
            {confirmDeleteSurvey?.points.length ?? 0} จุด?
          </>
        }
        confirmLabel="ลบรอบนี้"
        onConfirm={() => deleteSurvey(confirmDeleteSurvey!.id)}
        onDone={() => {
          if (selectedId) void loadSurveys(selectedId);
          router.refresh();
        }}
      />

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
.gcb-map-fs > .leaflet-container { height: 100% !important; min-height: 0 !important; }
.gcb-plot-label { background: rgba(15,23,42,.55); border: 0; box-shadow: none; color: #fff; font-size: 11px; font-weight: 600; padding: 1px 5px; border-radius: 4px; }
.gcb-plot-label::before { display: none; }
.gcb-hide-labels .gcb-plot-label { display: none; }
.gcb-vertex { display: block; width: 22px; height: 22px; border-radius: 9999px; background: #facc15; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.5); }
.gcb-vertex.is-first { background: #f97316; }
.gcb-vertex.is-active { background: #ef4444; transform: scale(1.15); }
.gcb-mid { display: block; width: 18px; height: 18px; border-radius: 9999px; background: rgba(255,255,255,.75); border: 2px solid #facc15; }
.gcb-drawing.leaflet-container { cursor: crosshair; }
.gcb-pixelated { image-rendering: pixelated; image-rendering: crisp-edges; }
.leaflet-container { font-family: inherit; }
`;
