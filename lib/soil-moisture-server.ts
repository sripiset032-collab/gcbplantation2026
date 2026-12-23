/**
 * Step 59: pulls Sentinel-1 radar statistics per plot from Copernicus (same free account as NDVI). Server only.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { CATALOG_PATHS, CRS84, shPost } from "@/lib/ndvi-server";
import { metresPerDegree } from "@/lib/growth";
import { openRing, type PolygonGeometry } from "@/lib/geo";
import { parseSeries, type MoistureObs } from "@/lib/soil-moisture";

const STATS_PATHS = ["/statistics/v1", "/api/v1/statistics"];
export const MOISTURE_NOT_READY = "ยังไม่ได้รัน SQL ของ step 59 (step59-soil-moisture.sql) ใน Supabase";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(Date.parse(`${d}T00:00:00Z`) + n * DAY);

type Direction = "ASCENDING" | "DESCENDING";

const EVALSCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["VV", "VH", "localIncidenceAngle", "dataMask"] }],
    output: [{ id: "s1", bands: 3, sampleType: "FLOAT32" }, { id: "dataMask", bands: 1 }]
  };
}
function evaluatePixel(s) {
  return { s1: [s.VV, s.VH, s.localIncidenceAngle], dataMask: [s.dataMask === 1 && s.VV > 0 ? 1 : 0] };
}`;

/** Newest Sentinel-1 date (UTC) over the bbox and the pass directions seen in the last 40 days. */
async function findPasses(bbox: [number, number, number, number]): Promise<{ newest: string | null; directions: Direction[] }> {
  const now = Date.now();
  const res = await shPost(
    CATALOG_PATHS,
    {
      bbox,
      datetime: `${iso(now - 40 * DAY)}T00:00:00Z/${new Date(now).toISOString().slice(0, 19)}Z`,
      collections: ["sentinel-1-grd"],
      limit: 100,
    },
    "application/geo+json",
  );
  if (!res.ok) throw new Error(`ค้นหาภาพ Sentinel-1 ไม่สำเร็จ (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { features?: { properties?: Record<string, unknown> }[] };
  let newest: string | null = null;
  const dirs = new Set<Direction>();
  for (const f of json.features ?? []) {
    const date = String(f.properties?.datetime ?? "").slice(0, 10);
    if (date && (!newest || date > newest)) newest = date;
    const o = String(f.properties?.["sat:orbit_state"] ?? "").toUpperCase();
    if (o === "ASCENDING" || o === "DESCENDING") dirs.add(o);
  }
  return { newest, directions: dirs.size ? [...dirs] : ["DESCENDING", "ASCENDING"] };
}

interface BandStats {
  stats?: { mean?: number | string; sampleCount?: number; noDataCount?: number };
}

/** Statistical API response → one observation per pass. Exported for tests. */
export function parseStats(json: unknown, direction: Direction): MoistureObs[] {
  const rows = (json as { data?: { interval?: { from?: string }; outputs?: Record<string, { bands?: Record<string, BandStats> }> }[] }).data ?? [];
  const out: MoistureObs[] = [];
  for (const r of rows) {
    const bands = r.outputs?.s1?.bands;
    const utc = r.interval?.from?.slice(0, 10);
    if (!bands || !utc) continue;
    const vv = Number(bands.B0?.stats?.mean);
    const vh = Number(bands.B1?.stats?.mean);
    const angle = Number(bands.B2?.stats?.mean);
    const n = Number(bands.B0?.stats?.sampleCount ?? 0) - Number(bands.B0?.stats?.noDataCount ?? 0);
    if (!Number.isFinite(vv) || vv <= 0 || n <= 0) continue;
    const db = (v: number) => Math.round(10 * Math.log10(v) * 100) / 100;
    out.push({
      // Descending passes cross Thailand at ~23:00 UTC, i.e. ~06:00 the next day in Bangkok.
      d: direction === "DESCENDING" ? addDays(utc, 1) : utc,
      o: direction === "DESCENDING" ? "D" : "A",
      vv: db(vv),
      vh: Number.isFinite(vh) && vh > 0 ? db(vh) : null,
      a: Number.isFinite(angle) ? Math.round(angle * 10) / 10 : null,
      n,
    });
  }
  return out;
}

/** Copernicus asked us to stop (quota, rate limit, login): no point trying the other plots now. */
class StopPull extends Error {}

async function plotStats(boundary: PolygonGeometry, direction: Direction, from: string, to: string): Promise<MoistureObs[]> {
  const ring = openRing(boundary);
  const { mx, my } = metresPerDegree(ring.reduce((s, p) => s + p[1], 0) / ring.length);
  const res = await shPost(
    STATS_PATHS,
    {
      input: {
        bounds: { geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] }, properties: { crs: CRS84 } },
        data: [
          {
            type: "sentinel-1-grd",
            dataFilter: { acquisitionMode: "IW", polarization: "DV", resolution: "HIGH", orbitDirection: direction },
            processing: { backCoeff: "GAMMA0_ELLIPSOID", orthorectify: true },
          },
        ],
      },
      aggregation: {
        timeRange: { from: `${from}T00:00:00Z`, to: `${to}T00:00:00Z` },
        aggregationInterval: { of: "P1D" },
        evalscript: EVALSCRIPT,
        resx: 10 / mx,
        resy: 10 / my,
      },
    },
    "application/json",
  );
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    const msg = `ดึงข้อมูลเรดาร์ไม่สำเร็จ (${res.status}): ${text}`;
    if (res.status === 429) throw new StopPull("Copernicus จำกัดจำนวนครั้งชั่วคราว กรุณารอสักครู่แล้วกดใหม่");
    if (res.status === 401 || res.status === 403) throw new StopPull(msg);
    throw new Error(msg);
  }
  return parseStats(await res.json(), direction);
}

export type MoisturePullResult =
  | { ok: true; updated: number; remaining: number; failed: { id: string; name: string; error: string }[]; newest: string | null }
  | { ok: false; error: string };

/**
 * Brings the plots of one plant up to the newest satellite pass, as many as fit in the time limit.
 * First time (or redrawn outline) = the past year; afterwards only the last few weeks.
 * `db` reads the plots, `admin` (service key) writes.
 */
export async function pullMoistureForPlant(
  db: SupabaseClient,
  admin: SupabaseClient,
  plantId: string,
  opts: { deadlineMs?: number; skip?: string[] } = {},
): Promise<MoisturePullResult> {
  const started = Date.now();
  const deadline = opts.deadlineMs ?? 35_000;
  const [plotsRes, storedRes] = await Promise.all([
    db.from("sub_plots").select("id, name, boundary, boundary_updated_at").eq("plant_id", plantId).not("boundary", "is", null).order("name").limit(1000),
    admin.from("soil_moisture_plots").select("sub_plot_id, fetched_through, shape_at").eq("plant_id", plantId).limit(1000),
  ]);
  if (storedRes.error) {
    const missing = storedRes.error.code === "PGRST205" || storedRes.error.code === "42P01";
    return { ok: false, error: missing ? MOISTURE_NOT_READY : storedRes.error.message };
  }
  if (plotsRes.error) return { ok: false, error: plotsRes.error.message };
  const plots = (plotsRes.data ?? []).filter((p) => openRing(p.boundary as PolygonGeometry).length >= 3);
  if (!plots.length) return { ok: true, updated: 0, remaining: 0, failed: [], newest: null };

  try {
    let w = 180, s = 90, e = -180, n = -90;
    for (const p of plots)
      for (const [lng, lat] of openRing(p.boundary as PolygonGeometry)) {
        w = Math.min(w, lng); e = Math.max(e, lng); s = Math.min(s, lat); n = Math.max(n, lat);
      }
    const { newest, directions } = await findPasses([w, s, e, n]);
    if (!newest) return { ok: false, error: "ไม่พบภาพ Sentinel-1 ในช่วง 40 วันที่ผ่านมา" };

    const stored = new Map((storedRes.data ?? []).map((r) => [r.sub_plot_id as string, r]));
    const skip = new Set(opts.skip ?? []);
    const sameShape = (a: unknown, b: unknown) => (a ? Date.parse(String(a)) : 0) === (b ? Date.parse(String(b)) : 0);
    const todo = plots.filter((p) => {
      if (skip.has(p.id as string)) return false;
      const st = stored.get(p.id as string);
      return !st || !sameShape(st.shape_at, p.boundary_updated_at) || !st.fetched_through || String(st.fetched_through) < newest;
    });

    const to = addDays(iso(Date.now()), 1);
    const failed: { id: string; name: string; error: string }[] = [];
    let updated = 0;
    let next = 0;
    let stop: string | null = null;

    const worker = async () => {
      while (next < todo.length && !stop && Date.now() - started < deadline) {
        const p = todo[next++];
        const st = stored.get(p.id as string);
        const fresh = !st || !st.fetched_through || !sameShape(st.shape_at, p.boundary_updated_at);
        // 12 days of overlap picks up images that were published late.
        const from = fresh ? addDays(to, -366) : addDays(String(st.fetched_through), -12);
        try {
          const got = (await Promise.all(directions.map((dir) => plotStats(p.boundary as PolygonGeometry, dir, from, to)))).flat();
          let old: MoistureObs[] = [];
          if (!fresh) {
            const { data, error } = await admin.from("soil_moisture_plots").select("series").eq("sub_plot_id", p.id).single();
            if (error) throw new Error(error.message);
            old = parseSeries(data.series);
          }
          const byPass = new Map([...old, ...got].map((o) => [`${o.d}${o.o}`, o]));
          const keepFrom = addDays(to, -800);
          const series = [...byPass.values()].filter((o) => o.d >= keepFrom).sort((a, b) => (a.d < b.d ? -1 : 1));
          const { error } = await admin.from("soil_moisture_plots").upsert({
            sub_plot_id: p.id,
            plant_id: plantId,
            series,
            fetched_through: newest,
            shape_at: p.boundary_updated_at ?? null,
            updated_at: new Date().toISOString(),
          });
          if (error) throw new Error(error.message);
          updated++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (err instanceof StopPull) stop = msg;
          else failed.push({ id: p.id as string, name: p.name as string, error: msg });
        }
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    if (stop) return { ok: false, error: updated ? `${stop} (บันทึกแล้ว ${updated} แปลง)` : stop };
    return { ok: true, updated, remaining: todo.length - updated - failed.length, failed, newest };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
