/**
 * Step 27: circles drawn on the map to show which part of a plot was worked in an activity.
 * Safe on server and client.
 */
import { openRing, pointInRing, type LngLat, type PolygonGeometry } from "@/lib/geo";
import { metresPerDegree } from "@/lib/growth";

export interface WorkCircle {
  lng: number;
  lat: number;
  /** radius in metres */
  r: number;
}

/** One stage colour per ขั้นตอน (เตรียมดิน … ขนส่ง) for the map. */
export const STAGE_COLORS = ["#a16207", "#16a34a", "#0ea5e9", "#f97316", "#8b5cf6"];

export function cleanCircles(input: unknown): WorkCircle[] {
  if (!Array.isArray(input)) return [];
  const out: WorkCircle[] = [];
  for (const c of input.slice(0, 100)) {
    const lng = Number((c as WorkCircle)?.lng);
    const lat = Number((c as WorkCircle)?.lat);
    const r = Number((c as WorkCircle)?.r);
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
  const xs = circles.map((c) => ({ x: (c.lng - circles[0].lng) * mx, y: (c.lat - circles[0].lat) * my, r: c.r }));
  const minX = Math.min(...xs.map((c) => c.x - c.r));
  const maxX = Math.max(...xs.map((c) => c.x + c.r));
  const minY = Math.min(...xs.map((c) => c.y - c.r));
  const maxY = Math.max(...xs.map((c) => c.y + c.r));
  const step = Math.max(0.5, Math.max(maxX - minX, maxY - minY) / 600);
  const ring: LngLat[] | null = boundary ? openRing(boundary) : null;
  let hits = 0;
  for (let y = minY + step / 2; y < maxY; y += step) {
    for (let x = minX + step / 2; x < maxX; x += step) {
      if (!xs.some((c) => (x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r)) continue;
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
