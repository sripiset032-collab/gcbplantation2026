/**
 * Step 46: a PNG map of the day's work for the email (email apps can't run Leaflet or show SVG).
 * Background = the drone photo when the Plant has one (lib/drone-maps.ts), otherwise a plain map.
 * Worked plots are filled with their plan-type colour; drawn work areas are circles with a white edge.
 */
import { decodePng, encodePngRgba, type RawImage } from "@/lib/png";
import { DRONE_MAPS } from "@/lib/drone-maps";
import { metresPerDegree } from "@/lib/growth";
import type { OpsMapPlant } from "@/lib/daily-ops";

const OUT_W = 1200;
const MAX_H = 820;
/** smaller copy of the drone photo, made for the email map (public/maps) */
const EMAIL_BG: Record<string, string> = { "huai-rae": "/maps/huai-rae-drone-email.png" };

const bgCache = new Map<string, RawImage | null>();

async function droneBackground(name: string, baseUrl: string) {
  const dm = DRONE_MAPS.find((d) => d.source === name && EMAIL_BG[d.id]);
  if (!dm) return null;
  const url = `${baseUrl}${EMAIL_BG[dm.id]}`;
  if (!bgCache.has(url)) {
    try {
      const res = await fetch(url, { cache: "force-cache" });
      bgCache.set(url, res.ok ? decodePng(Buffer.from(await res.arrayBuffer())) : null);
    } catch {
      bgCache.set(url, null);
    }
  }
  const img = bgCache.get(url);
  if (!img) return null;
  const [[s, w], [n, e]] = dm.bounds;
  return { img, w, s, e, n };
}

function hex(c: string): [number, number, number] {
  const v = c.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

export async function buildOpsMapPng(m: OpsMapPlant, baseUrl: string): Promise<Buffer | null> {
  const workedIds = new Set(m.worked.map((x) => x.subPlotId));
  const bg = await droneBackground(m.name, baseUrl);

  // ---- extent: whole drone area (cropped to the plots) or the worked plots + circles
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  const take = (lng: number, lat: number) => {
    w = Math.min(w, lng);
    e = Math.max(e, lng);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  };
  const focusPlots = bg ? m.plots : m.plots.filter((p) => workedIds.has(p.id));
  for (const p of focusPlots) for (const [lng, lat] of p.boundary.coordinates[0]) take(lng, lat);
  for (const c of m.circles) {
    const { mx, my } = metresPerDegree(c.lat);
    take(c.lng - c.r / mx, c.lat - c.r / my);
    take(c.lng + c.r / mx, c.lat + c.r / my);
  }
  if (!Number.isFinite(w)) return null;
  const lat0 = (s + n) / 2;
  const { mx, my } = metresPerDegree(lat0);
  // at least 400 m across, plus a margin
  const padX = Math.max(((e - w) * 0.06), (400 / mx - (e - w)) / 2, 30 / mx);
  const padY = Math.max(((n - s) * 0.06), (250 / my - (n - s)) / 2, 30 / my);
  w -= padX;
  e += padX;
  s -= padY;
  n += padY;

  const widthM = (e - w) * mx;
  const heightM = (n - s) * my;
  let W = OUT_W;
  let H = Math.round((W * heightM) / widthM);
  if (H > MAX_H) {
    H = MAX_H;
    W = Math.round((H * widthM) / heightM);
  }
  const X = (lng: number) => ((lng - w) / (e - w)) * W;
  const Y = (lat: number) => ((n - lat) / (n - s)) * H;
  const px = new Uint8Array(W * H * 4);

  // ---- background
  for (let y = 0; y < H; y++) {
    const lat = n - ((y + 0.5) / H) * (n - s);
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      let r = 226, g = 232, b = 240; // slate-200
      if (bg) {
        const lng = w + ((x + 0.5) / W) * (e - w);
        const sx = Math.floor(((lng - bg.w) / (bg.e - bg.w)) * bg.img.width);
        const sy = Math.floor(((bg.n - lat) / (bg.n - bg.s)) * bg.img.height);
        if (sx >= 0 && sy >= 0 && sx < bg.img.width && sy < bg.img.height) {
          const ch = bg.img.channels;
          const i = (sy * bg.img.width + sx) * ch;
          r = bg.img.data[i];
          g = bg.img.data[ch >= 3 ? i + 1 : i];
          b = bg.img.data[ch >= 3 ? i + 2 : i];
        }
      }
      px[o] = r;
      px[o + 1] = g;
      px[o + 2] = b;
      px[o + 3] = 255;
    }
  }

  const blend = (x: number, y: number, [r, g, b]: [number, number, number], a: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const o = (y * W + x) * 4;
    px[o] = Math.round(px[o] * (1 - a) + r * a);
    px[o + 1] = Math.round(px[o + 1] * (1 - a) + g * a);
    px[o + 2] = Math.round(px[o + 2] * (1 - a) + b * a);
  };
  const dot = (x: number, y: number, rgb: [number, number, number], a: number, t: number) => {
    const h = Math.floor(t / 2);
    for (let yy = y - h; yy <= y + h; yy++) for (let xx = x - h; xx <= x + h; xx++) blend(xx, yy, rgb, a);
  };
  const line = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number], a: number, t: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= steps; i++) dot(Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps), rgb, a, t);
  };
  const fillRing = (ring: [number, number][], rgb: [number, number, number], a: number) => {
    const pts = ring.map(([lng, lat]) => [X(lng), Y(lat)] as const);
    const ys = pts.map((p) => p[1]);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5;
      const xs: number[] = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > yc !== yj > yc) xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[k + 1] - 0.5)); x++) blend(x, y, rgb, a);
    }
  };
  const outline = (ring: [number, number][], rgb: [number, number, number], a: number, t: number) => {
    for (let i = 1; i < ring.length; i++) line(X(ring[i - 1][0]), Y(ring[i - 1][1]), X(ring[i][0]), Y(ring[i][1]), rgb, a, t);
  };

  // ---- plots: all thin white, worked ones filled + coloured edge
  const colorOf = new Map(m.worked.map((x) => [x.subPlotId, x.color]));
  for (const p of m.plots) {
    const ring = p.boundary.coordinates[0] as [number, number][];
    if (!workedIds.has(p.id)) outline(ring, [255, 255, 255], bg ? 0.55 : 0.9, 1);
  }
  if (!bg) {
    // plain background: light fill for every plot so the area reads as a map
    for (const p of m.plots) if (!workedIds.has(p.id)) fillRing(p.boundary.coordinates[0] as [number, number][], [148, 163, 184], 0.35);
  }
  for (const p of m.plots) {
    if (!workedIds.has(p.id)) continue;
    const rgb = hex(colorOf.get(p.id) ?? "#64748B");
    const ring = p.boundary.coordinates[0] as [number, number][];
    fillRing(ring, rgb, 0.35);
    outline(ring, [255, 255, 255], 0.9, 5);
    outline(ring, rgb, 1, 3);
  }

  // ---- circles
  for (const c of m.circles) {
    const rgb = hex(c.color);
    if (c.pts) {
      // step 48b: rectangle / hand-drawn area
      fillRing(c.pts, rgb, 0.5);
      outline([...c.pts, c.pts[0]], [255, 255, 255], 1, 3);
      continue;
    }
    const cx = X(c.lng);
    const cy = Y(c.lat);
    const rx = (c.r / mx / (e - w)) * W;
    const ry = (c.r / my / (n - s)) * H;
    const r = Math.max(4, (rx + ry) / 2);
    for (let y = Math.floor(cy - r - 2); y <= Math.ceil(cy + r + 2); y++)
      for (let x = Math.floor(cx - r - 2); x <= Math.ceil(cx + r + 2); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d <= r - 1.5) blend(x, y, rgb, 0.5);
        else if (d <= r + 1.5) blend(x, y, [255, 255, 255], 1);
      }
  }

  return encodePngRgba(W, H, px);
}
