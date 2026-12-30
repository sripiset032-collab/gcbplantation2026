/**
 * Step 27: circles (step 48b: also rectangles / polygons) drawn on the map to show which part of a plot was worked in an activity.
 * Safe on server and client.
 */
import { openRing, pointInRing, type LngLat, type PolygonGeometry } from "@/lib/geo";
import { metresPerDegree } from "@/lib/growth";

export interface WorkCircle {
  lng: number;
  lat: number;
  /** radius in metres (for a polygon: distance from lng/lat to its farthest corner) */
  r: number;
  /**
   * Step 48b: when set, the shape is this polygon (rectangle or hand-drawn), corners as [lng, lat].
   * lng/lat/r still describe a circle around it, so old code and the SQL checks keep working.
   */
  pts?: [number, number][];
}

/** A polygon work area (rectangle / hand-drawn) from its corners [lng, lat]. */
export function polygonShape(pts: [number, number][]): WorkCircle {
  const lng = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const { mx, my } = metresPerDegree(lat);
  const r = Math.max(...pts.map(([x, y]) => Math.hypot((x - lng) * mx, (y - lat) * my)));
  return {
    lng: Math.round(lng * 1e7) / 1e7,
    lat: Math.round(lat * 1e7) / 1e7,
    r: Math.min(2000, Math.max(1, Math.round(r * 10) / 10)),
    pts: pts.map(([x, y]) => [Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7]),
  };
}

/** Rectangle from two opposite corners (north-up). */
export function rectShape(a: [number, number], b: [number, number]): WorkCircle {
  return polygonShape([
    [a[0], a[1]],
    [b[0], a[1]],
    [b[0], b[1]],
    [a[0], b[1]],
  ]);
}

/** Point-in-polygon on [x, y] pairs (ray casting). */
function inPoly(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function cleanCircles(input: unknown): WorkCircle[] {
  if (!Array.isArray(input)) return [];
  const out: WorkCircle[] = [];
  for (const c of input.slice(0, 100)) {
    const lng = Number((c as WorkCircle)?.lng);
    const lat = Number((c as WorkCircle)?.lat);
    const r = Number((c as WorkCircle)?.r);
    const rawPts = (c as WorkCircle)?.pts;
    if (Array.isArray(rawPts)) {
      const pts = rawPts
        .slice(0, 60)
        .map((q) => [Number(q?.[0]), Number(q?.[1])] as [number, number])
        .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90);
      if (pts.length >= 3) {
        const shape = polygonShape(pts);
        if (shape.r <= 2000) out.push(shape);
      }
      continue;
    }
    if ([lng, lat, r].every(Number.isFinite) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 && r >= 1 && r <= 2000) {
      out.push({ lng: Math.round(lng * 1e7) / 1e7, lat: Math.round(lat * 1e7) / 1e7, r: Math.round(r * 10) / 10 });
    }
  }
  return out;
}

/**
 * Area (ไร่) covered by the union of the circles, counted only inside the plot boundary when there is one.
 * Measured on a fine grid (at most about 600 × 600 cells), accurate to about 1%.
 */
export function circlesAreaRai(circles: WorkCircle[], boundary: PolygonGeometry | null): number {
  if (!circles.length) return 0;
  const lat0 = circles.reduce((s, c) => s + c.lat, 0) / circles.length;
  const { mx, my } = metresPerDegree(lat0);
  const xs = circles.map((c) => ({
    x: (c.lng - circles[0].lng) * mx,
    y: (c.lat - circles[0].lat) * my,
    r: c.r,
    ring: c.pts?.map(([lng, lat]) => [(lng - circles[0].lng) * mx, (lat - circles[0].lat) * my] as [number, number]) ?? null,
  }));
  const inside = (x: number, y: number, c: (typeof xs)[number]) =>
    c.ring ? inPoly(x, y, c.ring) : (x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r;
  const minX = Math.min(...xs.map((c) => c.x - c.r));
  const maxX = Math.max(...xs.map((c) => c.x + c.r));
  const minY = Math.min(...xs.map((c) => c.y - c.r));
  const maxY = Math.max(...xs.map((c) => c.y + c.r));
  const step = Math.max(0.5, Math.max(maxX - minX, maxY - minY) / 600);
  const ring: LngLat[] | null = boundary ? openRing(boundary) : null;
  let hits = 0;
  for (let y = minY + step / 2; y < maxY; y += step) {
    for (let x = minX + step / 2; x < maxX; x += step) {
      if (!xs.some((c) => inside(x, y, c))) continue;
      if (ring) {
        const lng = circles[0].lng + x / mx;
        const lat = circles[0].lat + y / my;
        if (!pointInRing([lng, lat], ring)) continue;
      }
      hits++;
    }
  }
  return (hits * step * step) / 1600;
}

/** Step 48d: activity types for colouring drawn areas (same colours as the daily report). */
export const WORK_TYPES: Record<string, { label: string; color: string }> = {
  cut: { label: "ตัด/เก็บเกี่ยว", color: "#EA580C" },
  water: { label: "ให้น้ำ", color: "#2563EB" },
  stump: { label: "เจียนตอ", color: "#CA8A04" },
  fertilizer: { label: "ให้ปุ๋ย", color: "#9333EA" },
  replant: { label: "ปลูกซ่อม", color: "#0D9488" },
  planting: { label: "ปลูกใหม่", color: "#16A34A" },
  disc3: { label: "ไถผาน 3", color: "#7C2D12" },
  disc7: { label: "ไถผาน 7", color: "#DB2777" },
  rotary: { label: "Rotary", color: "#0891B2" },
  soil: { label: "เตรียมดินอื่นๆ", color: "#A8A29E" },
  repair: { label: "งานซ่อม", color: "#B45309" },
  other: { label: "งานอื่นๆ", color: "#64748B" },
};
export const WORK_TYPE_ORDER = ["cut", "water", "stump", "fertilizer", "replant", "planting", "disc3", "disc7", "rotary", "soil", "repair", "other"];

/** Step 60: เจียนตอ / เจียรตอ (both spellings), also when the name mentions เก็บเกี่ยว. Not ตอน / ตอบ / ตอก, nor รดน้ำ / ใส่ปุ๋ย หลังเจียนตอ. */
export function isStumpTask(taskName: string): boolean {
  return /เจีย[นร]|ตอ(?![นบก])/.test(taskName) && !/น้ำ|ปุ๋ย/.test(taskName);
}

/** Step 60/66: ไถผาน 3 / ไถผาน 7 / Rotary (null = not one of them) */
export function tillageTypeOf(taskName: string): "disc3" | "disc7" | "rotary" | null {
  if (/น้ำ|ปุ๋ย/.test(taskName)) return null;
  if (/rotary|โรตาร/i.test(taskName)) return "rotary";
  const m = /ผาน\s*([37๓๗])(?![0-9๐-๙])/.exec(taskName);
  return m ? (m[1] === "3" || m[1] === "๓" ? "disc3" : "disc7") : null;
}

/** Activity type from its task name (and stage: 0 เตรียมดิน, 3 เก็บเกี่ยว). */
export function workTypeOf(taskName: string, stageIndex?: number | null): string {
  // Step 69: ขั้นที่ 6 งานซ่อม (ปลูกซ่อมยังเป็น "ปลูกซ่อม")
  if (stageIndex === 5 && !/ปลูก/.test(taskName)) return "repair";
  if (isStumpTask(taskName)) return "stump";
  const tillage = tillageTypeOf(taskName);
  if (tillage) return tillage;
  if (/ตัด|เก็บเกี่ยว/.test(taskName)) return "cut";
  if (/น้ำ/.test(taskName)) return "water";
  if (/ปุ๋ย/.test(taskName)) return "fertilizer";
  if (/ซ่อม/.test(taskName)) return "replant";
  if (/ปลูก/.test(taskName)) return "planting";
  if (stageIndex === 3) return "cut";
  if (stageIndex === 0 || /ไถ|ดิน/.test(taskName)) return "soil";
  return "other";
}
