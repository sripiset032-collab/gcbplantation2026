/**
 * Growth classes shared by the satellite NDVI layer and the field height survey.
 * Same five classes and colours as the plot-condition map tid sent (ดี / ปานกลาง / ต่ำ / ไม่มีต้น / อื่น ๆ).
 * Safe on server and client.
 */
import { openRing, pointInRing, type LngLat, type PolygonGeometry } from "@/lib/geo";

export type GrowthClass = "good" | "medium" | "low" | "bare" | "other";

export const GROWTH_CLASSES: GrowthClass[] = ["good", "medium", "low", "bare", "other"];

export const GROWTH_COLOR: Record<GrowthClass, string> = {
  good: "#1a9641",
  medium: "#f9dc8c",
  low: "#f0a479",
  bare: "#a50f15",
  other: "#9e9e9e",
};

export const GROWTH_RGB: Record<GrowthClass, [number, number, number]> = Object.fromEntries(
  GROWTH_CLASSES.map((c) => {
    const h = GROWTH_COLOR[c];
    return [c, [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]];
  }),
) as Record<GrowthClass, [number, number, number]>;

// --- Satellite NDVI ---------------------------------------------------------
export const NDVI_THRESHOLDS = { good: 0.6, medium: 0.45, low: 0.3 };

export const NDVI_LABEL: Record<GrowthClass, string> = {
  good: "ดี (NDVI ≥ 0.60)",
  medium: "ปานกลาง (0.45–0.60)",
  low: "ต่ำ - ไม่ดี (0.30–0.45)",
  bare: "ไม่มีต้น / ดินเปล่า (< 0.30)",
  other: "อื่น ๆ (เมฆ / เงาเมฆ / น้ำ)",
};

export function ndviClass(ndvi: number | null): GrowthClass {
  if (ndvi === null || !Number.isFinite(ndvi)) return "other";
  if (ndvi >= NDVI_THRESHOLDS.good) return "good";
  if (ndvi >= NDVI_THRESHOLDS.medium) return "medium";
  if (ndvi >= NDVI_THRESHOLDS.low) return "low";
  return "bare";
}

// --- Field height (metres) ----------------------------------------------------
export const HEIGHT_THRESHOLDS = { good: 1.75, medium: 1.25, low: 0.5 };

export const HEIGHT_LABEL: Record<GrowthClass, string> = {
  good: "ดี (≥ 1.75 ม.)",
  medium: "ปานกลาง (1.25–1.75 ม.)",
  low: "ต่ำ - ไม่ดี (0.5–1.25 ม.)",
  bare: "ไม่มีต้น / ล้มเหลว (< 0.5 ม.)",
  other: "อื่น ๆ (ไม่ได้ประเมิน · ไกลจุดวัด)",
};

export function heightClass(h: number | null): GrowthClass {
  if (h === null || !Number.isFinite(h)) return "other";
  if (h >= HEIGHT_THRESHOLDS.good) return "good";
  if (h >= HEIGHT_THRESHOLDS.medium) return "medium";
  if (h >= HEIGHT_THRESHOLDS.low) return "low";
  return "bare";
}

export type ClassBreakdown = Record<GrowthClass, number>;

export const emptyBreakdown = (): ClassBreakdown => ({ good: 0, medium: 0, low: 0, bare: 0, other: 0 });

export function breakdownTotal(b: ClassBreakdown): number {
  return GROWTH_CLASSES.reduce((s, c) => s + b[c], 0);
}

// --- Height survey interpolation (IDW on a 5×5 m grid) -----------------------

export interface HeightPoint {
  lng: number;
  lat: number;
  heightM: number;
}

export interface HeightGrid {
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
  cols: number;
  rows: number;
  /** class index per cell (row 0 = north), -1 = outside the plot */
  cells: Int8Array;
  /** rai per class, scaled so the total equals the plot area */
  rai: ClassBreakdown;
  meanHeight: number | null;
}

const WGS84_A = 6378137;
const WGS84_E2 = 0.00669437999014;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres per degree of longitude / latitude at a latitude. */
export function metresPerDegree(latDeg: number): { mx: number; my: number } {
  const lat = rad(latDeg);
  const w = 1 - WGS84_E2 * Math.sin(lat) ** 2;
  const m = (WGS84_A * (1 - WGS84_E2)) / w ** 1.5;
  const n = WGS84_A / Math.sqrt(w);
  return { mx: (Math.PI / 180) * n * Math.cos(lat), my: (Math.PI / 180) * m };
}

/**
 * Interpolates field height samples over the plot with inverse-distance weighting.
 * Cells further than maxDistM from every sample are "other" (not assessed), like the drone map.
 */
export function interpolateHeights(
  boundary: PolygonGeometry,
  points: HeightPoint[],
  plotAreaRai: number,
  opts: { cellM?: number; maxDistM?: number; power?: number } = {},
): HeightGrid | null {
  const ring = openRing(boundary);
  if (ring.length < 3 || points.length === 0) return null;
  const cellM = opts.cellM ?? 5;
  const maxDist = opts.maxDistM ?? 50;
  const power = opts.power ?? 2;

  const lngs = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  const west = Math.min(...lngs);
  const east = Math.max(...lngs);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const { mx, my } = metresPerDegree((south + north) / 2);
  // Keep the grid reasonable on huge plots (max ~250k cells).
  const spanX = (east - west) * mx;
  const spanY = (north - south) * my;
  const size = Math.max(cellM, Math.sqrt((spanX * spanY) / 250_000));
  const cols = Math.max(1, Math.ceil(spanX / size));
  const rows = Math.max(1, Math.ceil(spanY / size));
  const dLng = (east - west) / cols;
  const dLat = (north - south) / rows;

  const pts = points.map((p) => ({ x: (p.lng - west) * mx, y: (p.lat - south) * my, h: p.heightM }));
  const cells = new Int8Array(cols * rows).fill(-1);
  const counts = emptyBreakdown();
  let inside = 0;
  let sumH = 0;
  let nH = 0;
  const maxD2 = maxDist * maxDist;

  for (let r = 0; r < rows; r++) {
    const lat = north - (r + 0.5) * dLat;
    const cy = (lat - south) * my;
    for (let c = 0; c < cols; c++) {
      const lng = west + (c + 0.5) * dLng;
      if (!pointInRing([lng, lat] as LngLat, ring)) continue;
      inside++;
      const cx = (lng - west) * mx;
      let wSum = 0;
      let hSum = 0;
      let nearest = Infinity;
      let exact: number | null = null;
      for (const p of pts) {
        const d2 = (p.x - cx) ** 2 + (p.y - cy) ** 2;
        if (d2 < nearest) nearest = d2;
        if (d2 < 0.25) {
          exact = p.h;
          break;
        }
        const w = 1 / Math.pow(d2, power / 2);
        wSum += w;
        hSum += w * p.h;
      }
      let cls: GrowthClass;
      if (exact === null && nearest > maxD2) cls = "other";
      else {
        const h = exact ?? hSum / wSum;
        cls = heightClass(h);
        sumH += h;
        nH++;
      }
      cells[r * cols + c] = GROWTH_CLASSES.indexOf(cls);
      counts[cls]++;
    }
  }

  const rai = emptyBreakdown();
  if (inside > 0) for (const k of GROWTH_CLASSES) rai[k] = (counts[k] / inside) * plotAreaRai;
  return { bbox: [west, south, east, north], cols, rows, cells, rai, meanHeight: nH ? sumH / nH : null };
}
