/**
 * Sentinel-2 NDVI via the Copernicus Data Space Ecosystem (Sentinel Hub APIs, free account).
 * Server only: uses CDSE_CLIENT_ID / CDSE_CLIENT_SECRET.
 */
import { decodePng, encodePngRgba } from "@/lib/png";
import { GROWTH_CLASSES, GROWTH_RGB, emptyBreakdown, metresPerDegree, ndviClass, type ClassBreakdown } from "@/lib/growth";
import { openRing, pointInRing, type LngLat, type PolygonGeometry } from "@/lib/geo";

const TOKEN_URL =
  process.env.CDSE_TOKEN_URL ?? "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const SH_BASE = (process.env.CDSE_SH_URL ?? "https://sh.dataspace.copernicus.eu").replace(/\/$/, "");
// Current paths first, then the older /api/v1 ones (both have been in the CDSE docs).
const PROCESS_PATHS = ["/process/v1", "/api/v1/process"];
export const CATALOG_PATHS = ["/catalog/v1/search", "/api/v1/catalog/1.0.0/search"];
export const CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";

export function ndviConfigured(): boolean {
  return !!(process.env.CDSE_CLIENT_ID && process.env.CDSE_CLIENT_SECRET);
}

let cachedToken: { value: string; expires: number } | null = null;

async function token(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 30_000) return cachedToken.value;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.CDSE_CLIENT_ID ?? "",
      client_secret: process.env.CDSE_CLIENT_SECRET ?? "",
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 400
        ? "เข้าสู่ระบบ Copernicus ไม่ได้ กรุณาตรวจ CDSE_CLIENT_ID / CDSE_CLIENT_SECRET ใน Vercel"
        : `ขอ token จาก Copernicus ไม่สำเร็จ (${res.status})`,
    );
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

export async function shPost(paths: string[], body: unknown, accept: string): Promise<Response> {
  const auth = `Bearer ${await token()}`;
  let last: Response | null = null;
  for (const path of paths) {
    const res = await fetch(SH_BASE + path, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json", Accept: accept },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (res.status !== 404) return res;
    last = res;
  }
  return last!;
}

/** Dates (yyyy-mm-dd, newest first) with Sentinel-2 L2A scenes over the bbox, with tile cloud cover. */
export async function findSceneDates(
  bbox: [number, number, number, number],
  days = 60,
): Promise<{ date: string; cloud: number }[]> {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const res = await shPost(
    CATALOG_PATHS,
    {
      bbox,
      datetime: `${from.toISOString().slice(0, 19)}Z/${to.toISOString().slice(0, 19)}Z`,
      collections: ["sentinel-2-l2a"],
      limit: 100,
      fields: { include: ["id", "properties.datetime", "properties.eo:cloud_cover"] },
    },
    "application/geo+json",
  );
  if (!res.ok) throw new Error(`ค้นหาภาพ Sentinel-2 ไม่สำเร็จ (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as {
    features?: { properties?: { datetime?: string; "eo:cloud_cover"?: number } }[];
  };
  const byDate = new Map<string, number>();
  for (const f of json.features ?? []) {
    const dt = f.properties?.datetime;
    if (!dt) continue;
    // Sentinel-2 passes over Thailand ~10:30 local time, so the UTC date is the local date.
    const date = dt.slice(0, 10);
    const cloud = Number(f.properties?.["eo:cloud_cover"] ?? 100);
    byDate.set(date, Math.min(byDate.get(date) ?? 100, cloud));
  }
  return [...byDate.entries()].map(([date, cloud]) => ({ date, cloud })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

// Output: band 1 = (NDVI+1)*100 (0–200) · 254 = cloud/shadow/snow/defect · 253 = water · band 2 = alpha
const EVALSCRIPT = `//VERSION=3
function setup() {
  return { input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }], output: { bands: 2, sampleType: "UINT8" } };
}
function evaluatePixel(s) {
  if (s.dataMask === 0) return [0, 0];
  var scl = s.SCL;
  if (scl === 0 || scl === 1 || scl === 3 || scl === 8 || scl === 9 || scl === 10 || scl === 11) return [254, 255];
  if (scl === 6) return [253, 255];
  var sum = s.B08 + s.B04;
  if (sum <= 0) return [254, 255];
  var ndvi = (s.B08 - s.B04) / sum;
  return [Math.round((Math.max(-1, Math.min(1, ndvi)) + 1) * 100), 255];
}`;

export interface PlotShape {
  id: string;
  boundary: PolygonGeometry;
  /** area to report against (map area when drawn) */
  areaRai: number;
}

export interface NdviTile {
  bbox: [number, number, number, number];
  width: number;
  height: number;
  png: string;
}

export interface NdviPlotStat {
  subPlotId: string;
  meanNdvi: number | null;
  rai: ClassBreakdown;
}

export interface NdviResult {
  date: string;
  validRatio: number;
  tiles: NdviTile[];
  stats: NdviPlotStat[];
}

/** Groups nearby plots so one image covers a cluster instead of a whole district (saves quota). */
export function clusterPlots(plots: PlotShape[], cellDeg = 0.02): PlotShape[][] {
  const groups = new Map<string, PlotShape[]>();
  for (const p of plots) {
    const ring = openRing(p.boundary);
    const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length;
    const cy = ring.reduce((s, q) => s + q[1], 0) / ring.length;
    const key = `${Math.floor(cx / cellDeg)}:${Math.floor(cy / cellDeg)}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()];
}

export function bboxOf(plots: PlotShape[], padDeg = 0.0003): [number, number, number, number] {
  let w = 180, s = 90, e = -180, n = -90;
  for (const p of plots) {
    for (const [lng, lat] of openRing(p.boundary)) {
      w = Math.min(w, lng); e = Math.max(e, lng); s = Math.min(s, lat); n = Math.max(n, lat);
    }
  }
  return [w - padDeg, s - padDeg, e + padDeg, n + padDeg];
}

interface ClusterOutput {
  tile: NdviTile;
  stats: NdviPlotStat[];
  validPx: number;
  totalPx: number;
}

async function processCluster(plots: PlotShape[], date: string): Promise<ClusterOutput> {
  const bbox = bboxOf(plots);
  const [w, s, e, n] = bbox;
  const { mx, my } = metresPerDegree((s + n) / 2);
  const scale = Math.max(1, ((e - w) * mx) / 10 / 2500, ((n - s) * my) / 10 / 2500);
  const width = Math.max(1, Math.round(((e - w) * mx) / 10 / scale));
  const height = Math.max(1, Math.round(((n - s) * my) / 10 / scale));

  const res = await shPost(
    PROCESS_PATHS,
    {
      input: {
        // Only the bbox is sent. Plot outlines are applied here (analyse) instead: Copernicus rejects
        // a MultiPolygon whose plots overlap or whose outline crosses itself (COMMON_BAD_PAYLOAD).
        bounds: { bbox, properties: { crs: CRS84 } },
        data: [
          {
            type: "sentinel-2-l2a",
            dataFilter: { timeRange: { from: `${date}T00:00:00Z`, to: `${date}T23:59:59Z` }, mosaickingOrder: "leastCC" },
          },
        ],
      },
      output: { width, height, responses: [{ identifier: "default", format: { type: "image/png" } }] },
      evalscript: EVALSCRIPT,
    },
    "image/png",
  );
  if (!res.ok) throw new Error(`ดึงภาพ NDVI ไม่สำเร็จ (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const img = decodePng(Buffer.from(await res.arrayBuffer()));
  return analyse(img, bbox, plots);
}

/** Classifies pixels, paints the coloured overlay and measures each plot. Exported for tests. */
export function analyse(
  img: { width: number; height: number; channels: number; data: Uint8Array },
  bbox: [number, number, number, number],
  plots: PlotShape[],
): ClusterOutput {
  const { width, height, channels, data } = img;
  const [w, s, e, n] = bbox;
  const dLng = (e - w) / width;
  const dLat = (n - s) / height;
  const rgba = new Uint8Array(width * height * 4);
  const classIdx = new Int8Array(width * height).fill(-1);
  const ndviVal = new Float32Array(width * height).fill(NaN);

  // Pixels whose centre lies inside any plot of this cluster; everything else stays transparent.
  const inPlot = new Uint8Array(width * height);
  for (const p of plots) {
    const ring = openRing(p.boundary);
    const lngs = ring.map((q) => q[0]);
    const lats = ring.map((q) => q[1]);
    const c0 = Math.max(0, Math.floor((Math.min(...lngs) - w) / dLng));
    const c1 = Math.min(width - 1, Math.ceil((Math.max(...lngs) - w) / dLng));
    const r0 = Math.max(0, Math.floor((n - Math.max(...lats)) / dLat));
    const r1 = Math.min(height - 1, Math.ceil((n - Math.min(...lats)) / dLat));
    for (let r = r0; r <= r1; r++) {
      const lat = n - (r + 0.5) * dLat;
      for (let c = c0; c <= c1; c++) {
        if (!inPlot[r * width + c] && pointInRing([w + (c + 0.5) * dLng, lat] as LngLat, ring)) inPlot[r * width + c] = 1;
      }
    }
  }

  for (let i = 0; i < width * height; i++) {
    if (!inPlot[i]) continue;
    const v = data[i * channels];
    const alpha = channels === 2 || channels === 4 ? data[i * channels + channels - 1] : 255;
    if (alpha === 0) continue;
    const ndvi = v <= 200 ? v / 100 - 1 : null;
    const cls = ndviClass(ndvi);
    classIdx[i] = GROWTH_CLASSES.indexOf(cls);
    if (ndvi !== null) ndviVal[i] = ndvi;
    const [r, g, b] = GROWTH_RGB[cls];
    rgba.set([r, g, b, 255], i * 4);
  }

  let validPx = 0;
  let totalPx = 0;
  const stats: NdviPlotStat[] = plots.map((p) => {
    const ring = openRing(p.boundary);
    const lngs = ring.map((q) => q[0]);
    const lats = ring.map((q) => q[1]);
    const c0 = Math.max(0, Math.floor((Math.min(...lngs) - w) / dLng));
    const c1 = Math.min(width - 1, Math.ceil((Math.max(...lngs) - w) / dLng));
    const r0 = Math.max(0, Math.floor((n - Math.max(...lats)) / dLat));
    const r1 = Math.min(height - 1, Math.ceil((n - Math.min(...lats)) / dLat));
    const counts = emptyBreakdown();
    let inside = 0;
    let sum = 0;
    let cnt = 0;
    for (let r = r0; r <= r1; r++) {
      const lat = n - (r + 0.5) * dLat;
      for (let c = c0; c <= c1; c++) {
        const lng = w + (c + 0.5) * dLng;
        if (!pointInRing([lng, lat] as LngLat, ring)) continue;
        const i = r * width + c;
        if (classIdx[i] < 0) continue; // edge pixel the API left empty: not part of the plot
        inside++;
        const k = GROWTH_CLASSES[classIdx[i]];
        counts[k]++;
        if (!Number.isNaN(ndviVal[i])) {
          sum += ndviVal[i];
          cnt++;
        }
      }
    }
    totalPx += inside;
    validPx += inside - counts.other;
    const rai = emptyBreakdown();
    if (inside) for (const k of GROWTH_CLASSES) rai[k] = Math.round((counts[k] / inside) * p.areaRai * 100) / 100;
    return { subPlotId: p.id, meanNdvi: cnt ? Math.round((sum / cnt) * 1000) / 1000 : null, rai };
  });

  return {
    tile: { bbox, width, height, png: encodePngRgba(width, height, rgba).toString("base64") },
    stats,
    validPx,
    totalPx,
  };
}

/**
 * Finds the newest Sentinel-2 date whose image is mostly cloud-free over the plots
 * and returns the coloured tiles + per-plot class areas.
 */
export async function buildLatestNdvi(
  plots: PlotShape[],
  opts: { maxTries?: number; minValid?: number; deadlineMs?: number } = {},
): Promise<NdviResult | null> {
  const started = Date.now();
  const maxTries = opts.maxTries ?? 4;
  const minValid = opts.minValid ?? 0.7;
  const deadline = opts.deadlineMs ?? 45_000;

  const clusters = clusterPlots(plots);
  const dates = (await findSceneDates(bboxOf(plots))).filter((d) => d.cloud <= 80);
  let best: NdviResult | null = null;

  for (const { date } of dates.slice(0, maxTries)) {
    if (best && Date.now() - started > deadline) break;
    const outs: ClusterOutput[] = [];
    for (let i = 0; i < clusters.length; i += 4) {
      outs.push(...(await Promise.all(clusters.slice(i, i + 4).map((c) => processCluster(c, date)))));
    }
    const total = outs.reduce((s, o) => s + o.totalPx, 0);
    const valid = outs.reduce((s, o) => s + o.validPx, 0);
    const ratio = total ? valid / total : 0;
    const result: NdviResult = { date, validRatio: ratio, tiles: outs.map((o) => o.tile), stats: outs.flatMap((o) => o.stats) };
    if (!best || ratio > best.validRatio) best = result;
    if (ratio >= minValid) break;
  }
  return best;
}
