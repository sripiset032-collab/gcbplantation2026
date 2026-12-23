/**
 * Step 59: relative soil moisture from Sentinel-1 radar (safe on server and client).
 *
 * Wet soil reflects more C-band radar than dry soil. For every plot the newest VV backscatter is placed
 * between the plot's own driest and wettest readings of the past year (change detection):
 * 0 = as dry as it gets there, 100 = as wet as it gets there. It is NOT volumetric water content (%).
 * Each viewing geometry (pass direction + incidence angle) has its own dry/wet reference.
 */

export interface MoistureObs {
  /** Bangkok date of the pass */
  d: string;
  /** ascending (evening) / descending (early morning) */
  o: "A" | "D";
  vv: number;
  vh: number | null;
  /** incidence angle, degrees */
  a: number | null;
  /** 10 m pixels measured */
  n: number;
}

export type MoistureClass = "very_dry" | "dry" | "medium" | "moist" | "wet";
export type Confidence = "high" | "medium" | "low";

export const MOISTURE_ORDER: MoistureClass[] = ["very_dry", "dry", "medium", "moist", "wet"];

export const MOISTURE: Record<MoistureClass, { label: string; range: string; color: string }> = {
  very_dry: { label: "แห้งมาก", range: "0–19", color: "#a6611a" },
  dry: { label: "ค่อนข้างแห้ง", range: "20–39", color: "#dfb26b" },
  medium: { label: "ปานกลาง", range: "40–59", color: "#d9d9d9" },
  moist: { label: "ชื้น", range: "60–79", color: "#7fb3e0" },
  wet: { label: "ชื้นมาก / แฉะ", range: "80–100", color: "#1f5fae" },
};

export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };

export function moistureClass(index: number): MoistureClass {
  if (index < 20) return "very_dry";
  if (index < 40) return "dry";
  if (index < 60) return "medium";
  if (index < 80) return "moist";
  return "wet";
}

export interface MoisturePoint {
  date: string;
  index: number;
  orbit: "A" | "D";
}

export interface PlotMoisture {
  points: MoisturePoint[];
  latest: MoisturePoint | null;
  /** change from the previous pass seen from the same angle */
  delta: number | null;
  prevDate: string | null;
  confidence: Confidence;
  /** why the confidence is not high */
  reasons: string[];
}

/** Passes needed in one viewing geometry before a dry/wet reference means anything. */
export const MIN_PASSES = 10;
/** Smallest dry-to-wet spread (dB) that is more than radar noise. */
const MIN_RANGE_DB = 1.5;
/** Incidence angles further apart than this belong to different satellite tracks. */
const TRACK_GAP_DEG = 2.5;

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Splits passes into groups seen from the same direction and angle. */
function tracksOf(series: MoistureObs[]): MoistureObs[][] {
  const out: MoistureObs[][] = [];
  for (const o of ["A", "D"] as const) {
    const list = series.filter((s) => s.o === o).sort((x, y) => (x.a ?? 0) - (y.a ?? 0));
    let cur: MoistureObs[] = [];
    for (const s of list) {
      const prev = cur[cur.length - 1];
      if (prev && (s.a ?? 0) - (prev.a ?? 0) > TRACK_GAP_DEG) {
        out.push(cur);
        cur = [];
      }
      cur.push(s);
    }
    if (cur.length) out.push(cur);
  }
  return out;
}

export function computeMoisture(
  series: MoistureObs[],
  plot: { today: string; lastCutDate: string | null; ndvi: number | null },
): PlotMoisture {
  const yearAgo = new Date(Date.parse(`${plot.today}T00:00:00Z`) - 400 * 86_400_000).toISOString().slice(0, 10);
  const recent = series.filter((s) => s.d >= yearAgo && Number.isFinite(s.vv));
  const withRange: (MoisturePoint & { track: number; range: number; n: number })[] = [];
  tracksOf(recent).forEach((track, i) => {
    if (track.length < MIN_PASSES) return;
    const vv = track.map((s) => s.vv).sort((x, y) => x - y);
    const dry = quantile(vv, 0.05);
    const wet = quantile(vv, 0.95);
    const range = wet - dry;
    if (range <= 0) return;
    for (const s of track)
      withRange.push({
        date: s.d,
        orbit: s.o,
        index: Math.round(Math.max(0, Math.min(1, (s.vv - dry) / range)) * 100),
        track: i,
        range,
        n: s.n,
      });
  });
  withRange.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  const points = withRange.map(({ date, index, orbit }) => ({ date, index, orbit }));
  const last = withRange[withRange.length - 1];
  if (!last) return { points, latest: null, delta: null, prevDate: null, confidence: "low", reasons: ["ภาพย้อนหลังยังไม่พอ"] };

  const prev = [...withRange].reverse().find((p) => p.track === last.track && p.date < last.date) ?? null;

  const low: string[] = [];
  const mid: string[] = [];
  const sinceCut = plot.lastCutDate ? Math.round((Date.parse(last.date) - Date.parse(plot.lastCutDate.slice(0, 10))) / 86_400_000) : null;
  const justCut = sinceCut !== null && sinceCut >= 0 && sinceCut <= 30;
  if (!justCut) {
    if (plot.ndvi !== null && plot.ndvi >= 0.7) low.push("หญ้าหนาแน่น เรดาร์เห็นใบมากกว่าดิน");
    else if (plot.ndvi !== null && plot.ndvi >= 0.5) mid.push("มีหญ้าคลุมดินบางส่วน");
    else if (plot.ndvi === null) mid.push("ไม่มีค่า NDVI ไว้เช็กความหนาของหญ้า");
  }
  if (last.range < MIN_RANGE_DB) low.push("ค่าแทบไม่เปลี่ยนทั้งปี");
  if (last.n < 60) low.push("แปลงเล็กมาก");
  else if (last.n < 150) mid.push("แปลงค่อนข้างเล็ก");
  return {
    points,
    latest: { date: last.date, index: last.index, orbit: last.orbit },
    delta: prev ? last.index - prev.index : null,
    prevDate: prev?.date ?? null,
    confidence: low.length ? "low" : mid.length ? "medium" : "high",
    reasons: [...low, ...mid],
  };
}

/** Reads the stored jsonb defensively. */
export function parseSeries(v: unknown): MoistureObs[] {
  if (!Array.isArray(v)) return [];
  return (v as Record<string, unknown>[])
    .filter((r) => r && typeof r.d === "string" && (r.o === "A" || r.o === "D") && Number.isFinite(Number(r.vv)))
    .map((r) => ({
      d: r.d as string,
      o: r.o as "A" | "D",
      vv: Number(r.vv),
      vh: r.vh == null ? null : Number(r.vh),
      a: r.a == null ? null : Number(r.a),
      n: Number(r.n ?? 0),
    }));
}
