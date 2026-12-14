/**
 * Geometry helpers for the satellite map (no map library needed, safe on server and client).
 * Coordinates follow GeoJSON: [longitude, latitude].
 */

export type LngLat = [number, number];

export interface PolygonGeometry {
  type: "Polygon";
  coordinates: LngLat[][];
}

// WGS84 ellipsoid
const WGS84_A = 6378137;
const WGS84_E2 = 0.00669437999014;
const SQM_PER_RAI = 1600;

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Area of one ring in square metres. Farm plots are small (a few km at most), so the ring is
 * projected onto a local plane using the WGS84 radii of curvature at its centre latitude
 * (error well under 0.1% at plot scale), then measured with the shoelace formula.
 */
export function ringAreaSqm(ring: LngLat[]): number {
  const n = ring.length;
  if (n < 3) return 0;
  const lat0 = rad(ring.reduce((s, p) => s + p[1], 0) / n);
  const lng0 = ring[0][0];
  const w = 1 - WGS84_E2 * Math.sin(lat0) ** 2;
  const meridional = (WGS84_A * (1 - WGS84_E2)) / w ** 1.5; // M
  const primeVertical = WGS84_A / Math.sqrt(w); // N
  const xy = ring.map(([lng, lat]) => [rad(lng - lng0) * primeVertical * Math.cos(lat0), rad(lat) * meridional]);
  let twice = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % n];
    twice += x1 * y2 - x2 * y1;
  }
  return Math.abs(twice) / 2;
}

/** Area of a polygon (outer ring minus holes) in rai. */
export function polygonAreaRai(geom: PolygonGeometry): number {
  const [outer, ...holes] = geom.coordinates;
  if (!outer) return 0;
  const sqm = ringAreaSqm(outer) - holes.reduce((s, h) => s + ringAreaSqm(h), 0);
  return Math.max(0, sqm) / SQM_PER_RAI;
}

/** Open ring (no repeated last point) → closed GeoJSON polygon. */
export function toPolygon(points: LngLat[]): PolygonGeometry {
  const ring = points.map(([lng, lat]) => [round7(lng), round7(lat)] as LngLat);
  if (ring.length) ring.push([ring[0][0], ring[0][1]]);
  return { type: "Polygon", coordinates: [ring] };
}

/** GeoJSON polygon → open ring of [lng, lat] (drops the closing point). */
export function openRing(geom: PolygonGeometry | null): LngLat[] {
  const ring = geom?.coordinates?.[0] ?? [];
  if (ring.length > 1) {
    const [a, b] = [ring[0], ring[ring.length - 1]];
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1);
  }
  return ring.slice();
}

function round7(v: number) {
  return Math.round(v * 1e7) / 1e7;
}

/** Validates untrusted input (server action). Returns the cleaned polygon or an error in Thai. */
export function parsePolygon(input: unknown): { ok: true; geom: PolygonGeometry } | { ok: false; error: string } {
  const g = input as PolygonGeometry | null;
  if (!g || g.type !== "Polygon" || !Array.isArray(g.coordinates) || !Array.isArray(g.coordinates[0])) {
    return { ok: false, error: "รูปแบบขอบเขตแปลงไม่ถูกต้อง" };
  }
  const ring = g.coordinates[0];
  const points: LngLat[] = [];
  for (const p of ring) {
    if (!Array.isArray(p) || p.length < 2) return { ok: false, error: "พิกัดไม่ถูกต้อง" };
    const lng = Number(p[0]);
    const lat = Number(p[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      return { ok: false, error: "พิกัดไม่ถูกต้อง" };
    }
    points.push([lng, lat]);
  }
  const open = openRing({ type: "Polygon", coordinates: [points] });
  if (open.length < 3) return { ok: false, error: "ต้องมีอย่างน้อย 3 จุดจึงจะเป็นแปลงได้" };
  if (open.length > 2000) return { ok: false, error: "จุดมากเกินไป (สูงสุด 2,000 จุด)" };
  if (ringSelfIntersects(open)) {
    return { ok: false, error: "เส้นขอบแปลงตัดกันเอง กรุณาลากจุดให้เรียงรอบแปลงตามลำดับ (ไม่ไขว้กัน)" };
  }
  return { ok: true, geom: toPolygon(open) };
}

/** 12.3456 ไร่ → "12-1-38" (ไร่-งาน-ตารางวา) */
export function formatRaiNganWa(rai: number): string {
  const totalWa = Math.round(rai * 400);
  const r = Math.floor(totalWa / 400);
  const ngan = Math.floor((totalWa % 400) / 100);
  const wa = totalWa % 100;
  return `${r}-${ngan}-${wa}`;
}

export function formatRai(rai: number): string {
  return rai.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Centre of a ring (simple average, good enough for labels / fly-to). */
export function ringCenter(ring: LngLat[]): LngLat | null {
  if (!ring.length) return null;
  const s = ring.reduce((acc, [lng, lat]) => [acc[0] + lng, acc[1] + lat], [0, 0]);
  return [s[0] / ring.length, s[1] / ring.length];
}

// ---------------------------------------------------------------------------
// Plot status for colouring the map (derived from planting date / last cut)
// ---------------------------------------------------------------------------

export type PlotStatus = "waiting" | "recovering" | "growing" | "ready" | "overdue";

export const PLOT_STATUS: Record<PlotStatus, { label: string; color: string; hint: string }> = {
  waiting: { label: "รอปลูก", color: "#94a3b8", hint: "ยังไม่มีวันปลูก" },
  recovering: { label: "เพิ่งตัด", color: "#38bdf8", hint: "ตัดไม่เกิน 30 วัน" },
  growing: { label: "กำลังโต", color: "#22c55e", hint: "อายุน้อยกว่า 90 วัน" },
  ready: { label: "พร้อมตัด", color: "#f59e0b", hint: "อายุ 90–150 วัน" },
  overdue: { label: "เลยกำหนดตัด", color: "#ef4444", hint: "อายุเกิน 150 วัน" },
};

export const READY_FROM_DAY = 90;
export const OVERDUE_AFTER_DAY = 150;

export function plotStatus(
  plantingDate: string | null,
  lastCutDate: string | null,
  today: string,
): { status: PlotStatus; ageDays: number | null; since: "plant" | "cut" | null } {
  if (!plantingDate) return { status: "waiting", ageDays: null, since: null };
  const fromCut = !!lastCutDate && lastCutDate > plantingDate;
  const start = fromCut ? lastCutDate! : plantingDate;
  const age = Math.round(
    (Date.parse(`${today.slice(0, 10)}T00:00:00Z`) - Date.parse(`${start.slice(0, 10)}T00:00:00Z`)) / 86_400_000,
  );
  if (age < 0) return { status: "waiting", ageDays: age, since: fromCut ? "cut" : "plant" };
  let status: PlotStatus;
  if (fromCut && age <= 30) status = "recovering";
  else if (age < READY_FROM_DAY) status = "growing";
  else if (age <= OVERDUE_AFTER_DAY) status = "ready";
  else status = "overdue";
  return { status, ageDays: age, since: fromCut ? "cut" : "plant" };
}

/** Ray-casting point-in-polygon test (point and ring as [lng, lat]). */
export function pointInRing([x, y]: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Accepts "14.85, 100.75" (lat, lng as copied from Google Maps) or a Google Maps link containing @lat,lng. */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const at = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  const plain = text.match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/);
  const m = at ?? plain;
  if (!m) return null;
  let lat = Number(m[1]);
  let lng = Number(m[2]);
  // Thailand: lat 5–21, lng 97–106. Swap if typed the other way round.
  if (Math.abs(lat) > 90) [lat, lng] = [lng, lat];
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** True when two non-adjacent edges of the (open) ring cross, e.g. a bow-tie drawn out of order. */
export function ringSelfIntersects(ring: LngLat[]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  const cross = (o: LngLat, a: LngLat, b: LngLat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (let i = 0; i < n; i++) {
    const a1 = ring[i];
    const a2 = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent through the closing edge
      const b1 = ring[j];
      const b2 = ring[(j + 1) % n];
      const d1 = cross(b1, b2, a1);
      const d2 = cross(b1, b2, a2);
      const d3 = cross(a1, a2, b1);
      const d4 = cross(a1, a2, b2);
      if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    }
  }
  return false;
}
