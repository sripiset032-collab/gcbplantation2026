import type { SupabaseClient } from "@supabase/supabase-js";
import { daysBetween } from "@/lib/format";

/**
 * Step 44: เช็กแปลงทุก 2 สัปดาห์ (หรือเดือนละครั้ง)
 * - เทียบ NDVI ของแต่ละแปลงกับภาพของรอบก่อน (ไม่นับแปลงที่ตัดในช่วงนั้น)
 * - เทียบกับแปลงที่ตัดมานานใกล้กัน (± peer_window_days) ใน Plant เดียวกัน
 * - % พื้นที่ต่ำ/โล่งในแปลง
 * - คาดการณ์ตันรอบตัดถัดไปจากตัน/ไร่ที่ตัดได้จริง (ใบส่งมอบที่ระบุไร่ที่ตัด)
 * ไฟล์นี้ใช้ได้ทั้งฝั่ง server และ client (ไม่มี next/headers)
 */

export interface PlotCheckSettings {
  enabled: boolean;
  dayOfMonth: number;
  /** 2 = twice a month (day and day+15) */
  checksPerMonth: number;
  watchDrop: number;
  urgentDrop: number;
  watchPeer: number;
  urgentPeer: number;
  watchLowPct: number;
  urgentLowPct: number;
  recentCutDays: number;
  peerWindowDays: number;
  cutCycleDays: number;
  extraEmails: string;
}

export const DEFAULT_PLOT_CHECK_SETTINGS: PlotCheckSettings = {
  enabled: true,
  dayOfMonth: 1,
  checksPerMonth: 2,
  watchDrop: 0.1,
  urgentDrop: 0.15,
  watchPeer: 0.1,
  urgentPeer: 0.15,
  watchLowPct: 25,
  urgentLowPct: 35,
  recentCutDays: 21,
  peerWindowDays: 15,
  cutCycleDays: 60,
  extraEmails: "",
};

export function parsePlotCheckSettings(r: Record<string, unknown> | null | undefined): PlotCheckSettings {
  const d = DEFAULT_PLOT_CHECK_SETTINGS;
  if (!r) return { ...d };
  const n = (v: unknown, def: number) => (v === null || v === undefined || Number.isNaN(Number(v)) ? def : Number(v));
  return {
    enabled: r.enabled === undefined ? d.enabled : Boolean(r.enabled),
    dayOfMonth: n(r.day_of_month, d.dayOfMonth),
    checksPerMonth: n(r.checks_per_month, d.checksPerMonth) === 1 ? 1 : 2,
    watchDrop: n(r.watch_drop, d.watchDrop),
    urgentDrop: n(r.urgent_drop, d.urgentDrop),
    watchPeer: n(r.watch_peer, d.watchPeer),
    urgentPeer: n(r.urgent_peer, d.urgentPeer),
    watchLowPct: n(r.watch_low_pct, d.watchLowPct),
    urgentLowPct: n(r.urgent_low_pct, d.urgentLowPct),
    recentCutDays: n(r.recent_cut_days, d.recentCutDays),
    peerWindowDays: n(r.peer_window_days, d.peerWindowDays),
    cutCycleDays: n(r.cut_cycle_days, d.cutCycleDays),
    extraEmails: String(r.extra_emails ?? ""),
  };
}

export function settingsToRow(s: PlotCheckSettings): Record<string, unknown> {
  return {
    enabled: s.enabled,
    day_of_month: s.dayOfMonth,
    checks_per_month: s.checksPerMonth,
    watch_drop: s.watchDrop,
    urgent_drop: s.urgentDrop,
    watch_peer: s.watchPeer,
    urgent_peer: s.urgentPeer,
    watch_low_pct: s.watchLowPct,
    urgent_low_pct: s.urgentLowPct,
    recent_cut_days: s.recentCutDays,
    peer_window_days: s.peerWindowDays,
    cut_cycle_days: s.cutCycleDays,
    extra_emails: s.extraEmails.trim() || null,
  };
}

export type CheckStatus = "urgent" | "watch" | "ok" | "cut" | "nodata";

export const STATUS_LABEL: Record<CheckStatus, string> = {
  urgent: "ต้องดูด่วน",
  watch: "เฝ้าดู",
  ok: "ปกติ",
  cut: "เพิ่งตัด",
  nodata: "ไม่มีข้อมูล/เมฆ",
};
export const STATUS_ORDER: CheckStatus[] = ["urgent", "watch", "ok", "cut", "nodata"];

export interface CheckRow {
  id: string;
  name: string;
  areaRai: number;
  ndvi: number | null;
  prevNdvi: number | null;
  delta: number | null;
  /** วันหลังตัด ณ วันที่ของภาพ (null = ไม่รู้วันตัด) */
  dsc: number | null;
  lastCut: string | null;
  peerDiff: number | null;
  peerN: number;
  lowPct: number | null;
  cloudPct: number | null;
  status: CheckStatus;
  reasons: string[];
  /** ตัน/ไร่ เฉลี่ยจากการตัดที่ผ่านมา */
  tpr: number | null;
  cuts: number;
}

export interface ForecastPlot {
  id: string;
  name: string;
  due: string;
  rai: number;
  tpr: number | null;
  tons: number | null;
  basis: "plot" | "plant" | "none";
}

export interface Forecast {
  from: string;
  to: string;
  plots: ForecastPlot[];
  rai: number;
  tons: number;
  /** ตัน/ไร่ เฉลี่ยทั้ง Plant */
  avgTpr: number | null;
  /** จำนวนครั้งที่ตัดที่ใช้คำนวณ */
  cuts: number;
}

export type CheckCounts = Record<CheckStatus, number>;

export interface PlotCheckResult {
  plantId: string;
  sceneDate: string | null;
  prevSceneDate: string | null;
  counts: CheckCounts;
  rows: CheckRow[];
  forecast: Forecast | null;
  note: string | null;
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);

function median(list: number[]): number {
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const emptyCounts = (): CheckCounts => ({ urgent: 0, watch: 0, ok: 0, cut: 0, nodata: 0 });

/** Runs the check for one plant on the newest stored NDVI scene. `db` must see every plot (service key) for the cron. */
export async function computePlotCheck(db: SupabaseClient, plantId: string, today: string, s: PlotCheckSettings): Promise<PlotCheckResult> {
  const empty: PlotCheckResult = { plantId, sceneDate: null, prevSceneDate: null, counts: emptyCounts(), rows: [], forecast: null, note: null };

  const [plotsRes, scenesRes] = await Promise.all([
    db.from("sub_plots").select("*").eq("plant_id", plantId).order("name"),
    db.from("ndvi_scenes").select("id, scene_date").eq("plant_id", plantId).order("scene_date", { ascending: false }).limit(24),
  ]);
  if (plotsRes.error) throw new Error(`โหลดแปลงไม่สำเร็จ: ${plotsRes.error.message}`);
  const plots = ((plotsRes.data ?? []) as Row[]).filter((p) => p.boundary);
  if (!plots.length) return { ...empty, note: "ยังไม่มีแปลงที่วาดขอบเขต" };
  if (scenesRes.error) return { ...empty, note: "ยังไม่ได้รัน SQL ของ step 22 (NDVI)" };
  const scenes = (scenesRes.data ?? []) as { id: string; scene_date: string }[];
  if (!scenes.length) return { ...empty, note: "ยังไม่เคยดึงภาพ NDVI" };

  const cur = scenes[0];
  const curDate = day(cur.scene_date)!;
  // ภาพของรอบก่อน: ห่างอย่างน้อย 10 วัน (ทุก 2 สัปดาห์) หรือ 20 วัน (เดือนละครั้ง)
  const gap = s.checksPerMonth === 2 ? 10 : 20;
  const prev = scenes.find((x) => daysBetween(day(x.scene_date)!, curDate) >= gap) ?? null;
  const prevDate = prev ? day(prev.scene_date) : null;

  const since = addDays(today, -400);
  const [statsRes, harvRes, delRes, splitRes] = await Promise.all([
    db.from("ndvi_plot_stats").select("*").in("scene_id", prev ? [cur.id, prev.id] : [cur.id]),
    db.from("activities").select("sub_plot_id, actual_date").eq("stage_index", 3).eq("plant_id", plantId).not("actual_date", "is", null).gte("actual_date", since).limit(5000),
    db.from("deliveries").select("*").eq("plant_id", plantId).gte("delivery_date", addDays(today, -365)).limit(5000),
    db.from("delivery_plots").select("*").eq("plant_id", plantId).limit(10000),
  ]);
  if (statsRes.error) throw new Error(`โหลดค่า NDVI ไม่สำเร็จ: ${statsRes.error.message}`);

  const statOf = new Map<string, Row>();
  const prevStatOf = new Map<string, Row>();
  for (const st of (statsRes.data ?? []) as Row[]) {
    if (st.scene_id === cur.id) statOf.set(String(st.sub_plot_id), st);
    else prevStatOf.set(String(st.sub_plot_id), st);
  }

  // วันตัดของแต่ละแปลง: งานตัด (stage 3, มาจากใบส่งมอบ/รายงานปฏิทิน) + last_cut_date
  const cutDates = new Map<string, string[]>();
  const addCut = (id: string, d: string | null) => {
    if (!d) return;
    cutDates.set(id, [...(cutDates.get(id) ?? []), d]);
  };
  if (!harvRes.error) for (const a of (harvRes.data ?? []) as Row[]) addCut(String(a.sub_plot_id), day(a.actual_date));
  for (const p of plots) addCut(String(p.id), day(p.last_cut_date));

  // ตัน/ไร่ จากใบส่งมอบที่ระบุไร่ที่ตัด
  const tonsRai = new Map<string, { tons: number; rai: number; days: Set<string> }>();
  // Step 65: ตันรายแปลงที่ระบบประมาณ ไม่ใช้เป็น ตัน/ไร่ ของแปลงนั้น แต่ยังนับในค่าเฉลี่ยของ Plant
  let estTons = 0;
  let estRai = 0;
  const addYield = (id: string, tons: number, rai: number | null, d: string | null) => {
    if (!rai || rai <= 0 || !(tons > 0)) return;
    const y = tonsRai.get(id) ?? { tons: 0, rai: 0, days: new Set<string>() };
    y.tons += tons;
    y.rai += rai;
    if (d) y.days.add(d);
    tonsRai.set(id, y);
  };
  if (!delRes.error) {
    const dels = (delRes.data ?? []) as Row[];
    const delById = new Map(dels.map((d) => [String(d.id), d]));
    const splitIds = new Set<string>();
    if (!splitRes.error)
      for (const sp of (splitRes.data ?? []) as Row[]) {
        const d = delById.get(String(sp.delivery_id));
        if (!d) continue; // older than a year
        splitIds.add(String(sp.delivery_id));
        if (sp.tons_estimated) {
          if (Number(sp.rai ?? 0) > 0) {
            estTons += Number(sp.tons ?? 0);
            estRai += Number(sp.rai);
          }
          continue;
        }
        addYield(String(sp.sub_plot_id), Number(sp.tons ?? 0), num(sp.rai), day(d.delivery_date));
      }
    for (const d of dels) if (!splitIds.has(String(d.id))) addYield(String(d.sub_plot_id), Number(d.net_weight_tons ?? 0), num(d.cut_rai), day(d.delivery_date));
  }
  let plantTons = estTons;
  let plantRai = estRai;
  let plantCuts = 0;
  for (const y of tonsRai.values()) {
    plantTons += y.tons;
    plantRai += y.rai;
    plantCuts += y.days.size;
  }
  const avgTpr = plantRai > 0 ? r2(plantTons / plantRai) : null;

  const rows: CheckRow[] = plots.map((p) => {
    const id = String(p.id);
    const st = statOf.get(id);
    const pst = prevStatOf.get(id);
    const areaRai = Number(p.boundary_area_rai ?? p.area_rai ?? 0);
    const cuts = (cutDates.get(id) ?? []).filter((d) => d <= curDate).sort();
    const lastCut = cuts.length ? cuts[cuts.length - 1] : null;
    const dsc = lastCut ? daysBetween(lastCut, curDate) : null;
    const cutBetween = prevDate ? (cutDates.get(id) ?? []).some((d) => d > prevDate && d <= curDate) : false;
    const y = tonsRai.get(id);

    const share = (x: Row | undefined) => {
      if (!x) return { low: null as number | null, cloud: null as number | null };
      const g = Number(x.good_rai ?? 0), m = Number(x.medium_rai ?? 0), l = Number(x.low_rai ?? 0), b = Number(x.bare_rai ?? 0), o = Number(x.other_rai ?? 0);
      const total = g + m + l + b + o;
      if (total <= 0) return { low: null, cloud: null };
      const seen = total - o;
      return { low: seen > 0 ? Math.round(((l + b) / seen) * 1000) / 10 : null, cloud: Math.round((o / total) * 1000) / 10 };
    };
    const now = share(st);
    const before = share(pst);
    const ndvi = num(st?.mean_ndvi);
    const prevNdvi = before.cloud !== null && before.cloud > 50 ? null : num(pst?.mean_ndvi);

    let status: CheckStatus = "ok";
    if (ndvi === null || now.cloud === null || now.cloud > 50) status = "nodata";
    else if (cutBetween || (dsc !== null && dsc < s.recentCutDays)) status = "cut";

    return {
      id,
      name: String(p.name ?? ""),
      areaRai: r2(areaRai),
      ndvi,
      prevNdvi,
      delta: ndvi !== null && prevNdvi !== null ? r3(ndvi - prevNdvi) : null,
      dsc,
      lastCut,
      peerDiff: null,
      peerN: 0,
      lowPct: now.low,
      cloudPct: now.cloud,
      status,
      reasons: status === "nodata" ? ["มีเมฆมาก หรือไม่มีข้อมูลในภาพนี้"] : status === "cut" ? [lastCut ? `ตัดเมื่อ ${lastCut} (NDVI ลดเพราะตัด ไม่นับเป็นปัญหา)` : "ตัดในช่วงนี้"] : [],
      tpr: y && y.rai > 0 ? r2(y.tons / y.rai) : null,
      cuts: y?.days.size ?? 0,
    };
  });

  // เทียบกับแปลงที่ตัดมานานใกล้กัน
  const judged = rows.filter((r) => r.status === "ok" && r.dsc !== null && r.ndvi !== null);
  for (const r of judged) {
    const peers = judged.filter((o) => o.id !== r.id && Math.abs((o.dsc ?? 0) - (r.dsc ?? 0)) <= s.peerWindowDays).map((o) => o.ndvi as number);
    if (peers.length >= 3) {
      r.peerN = peers.length;
      r.peerDiff = r3((r.ndvi as number) - median(peers));
    }
  }

  const fmt = (v: number) => v.toFixed(2);
  for (const r of rows) {
    if (r.status !== "ok") continue;
    const lv = { level: 0 };
    const bump = (l: 1 | 2, why: string) => {
      lv.level = Math.max(lv.level, l);
      r.reasons.push(why);
    };
    if (r.delta !== null && r.delta <= -s.watchDrop) bump(r.delta <= -s.urgentDrop ? 2 : 1, `NDVI ลดลง ${fmt(-r.delta)} จากรอบก่อน (ไม่มีการตัดในช่วงนี้)`);
    if (r.peerDiff !== null && r.peerDiff <= -s.watchPeer) {
      const lo = Math.max(0, (r.dsc ?? 0) - s.peerWindowDays);
      bump(r.peerDiff <= -s.urgentPeer ? 2 : 1, `ต่ำกว่าแปลงอายุใกล้กัน (${lo}–${(r.dsc ?? 0) + s.peerWindowDays} วันหลังตัด, ${r.peerN} แปลง) ${fmt(-r.peerDiff)}`);
    }
    if (r.lowPct !== null && r.lowPct >= s.watchLowPct) bump(r.lowPct >= s.urgentLowPct ? 2 : 1, `พื้นที่ต่ำ/โล่ง ${Math.round(r.lowPct)}% ของแปลง`);
    r.status = lv.level === 2 ? "urgent" : lv.level === 1 ? "watch" : "ok";
  }

  const counts = emptyCounts();
  for (const r of rows) counts[r.status]++;
  rows.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || (a.delta ?? 0) - (b.delta ?? 0) || a.name.localeCompare(b.name, "th"));

  // คาดการณ์รอบตัดถัดไป: แปลงที่ครบรอบภายใน 30 วันนับจากวันนี้ (รวมที่เลยรอบแล้วแต่ยังไม่ตัด)
  const to = addDays(today, 30);
  const fPlots: ForecastPlot[] = [];
  for (const p of plots) {
    const id = String(p.id);
    const all = (cutDates.get(id) ?? []).sort();
    const last = all.length ? all[all.length - 1] : null;
    if (!last) continue;
    const due = addDays(last, s.cutCycleDays);
    if (due > to) continue;
    const rai = r2(Number(p.planted_rai ?? p.area_rai ?? p.boundary_area_rai ?? 0));
    const own = rows.find((r) => r.id === id)?.tpr ?? null;
    const tpr = own ?? avgTpr;
    fPlots.push({ id, name: String(p.name ?? ""), due, rai, tpr, tons: tpr !== null ? r2(tpr * rai) : null, basis: own !== null ? "plot" : avgTpr !== null ? "plant" : "none" });
  }
  fPlots.sort((a, b) => a.due.localeCompare(b.due));
  const forecast: Forecast = {
    from: today,
    to,
    plots: fPlots,
    rai: r2(fPlots.reduce((sum, f) => sum + f.rai, 0)),
    tons: r2(fPlots.reduce((sum, f) => sum + (f.tons ?? 0), 0)),
    avgTpr,
    cuts: plantCuts,
  };

  return { plantId, sceneDate: curDate, prevSceneDate: prevDate, counts, rows, forecast, note: prev ? null : "ยังไม่มีภาพรอบก่อนให้เทียบ (เทียบได้เฉพาะกับแปลงอายุใกล้กัน)" };
}

/** Check days of a month, e.g. [1, 16]. */
export function checkDays(s: PlotCheckSettings): number[] {
  return s.checksPerMonth === 2 ? [s.dayOfMonth, s.dayOfMonth + 15] : [s.dayOfMonth];
}

/** Start date of the check round that `today` falls in (null = before this month's first check day). */
export function periodOf(today: string, s: PlotCheckSettings): string | null {
  const dom = Number(today.slice(8, 10));
  const days = checkDays(s).filter((d) => d <= dom);
  return days.length ? `${today.slice(0, 7)}-${String(days[days.length - 1]).padStart(2, "0")}` : null;
}

/** Label of a check round: 'รอบ 16 ธ.ค. 69' */
export const periodLabel = (iso: string) => `รอบ ${shortThai(iso)}`;

/** Human text of the schedule: 'วันที่ 1 และ 16 ของทุกเดือน' */
export const scheduleText = (s: PlotCheckSettings) => `วันที่ ${checkDays(s).join(" และ ")} ของทุกเดือน`;

/** First day of the month of an ISO date. */
export const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** '2026-12-01' → 'ธ.ค. 69' */
export function monthLabel(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return `${TH_MONTHS[m - 1]} ${String(y + 543).slice(-2)}`;
}
/** '2026-11-28' → '28 พ.ย. 69' */
export function shortThai(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${TH_MONTHS[m - 1]} ${String(y + 543).slice(-2)}`;
}

export interface StoredCheck extends PlotCheckResult {
  id: string;
  checkMonth: string;
  checkedAt: string;
  pullNote: string | null;
  emailedAt: string | null;
  emailNote: string | null;
}

export function parseStoredCheck(r: Row): StoredCheck {
  const counts = { ...emptyCounts(), ...((r.counts as Partial<CheckCounts>) ?? {}) };
  return {
    id: String(r.id),
    plantId: String(r.plant_id),
    checkMonth: day(r.check_month) ?? "",
    checkedAt: String(r.checked_at ?? ""),
    sceneDate: day(r.scene_date),
    prevSceneDate: day(r.prev_scene_date),
    counts,
    rows: (r.rows as CheckRow[]) ?? [],
    forecast: (r.forecast as Forecast | null) ?? null,
    note: null,
    pullNote: (r.pull_note as string | null) ?? null,
    emailedAt: (r.emailed_at as string | null) ?? null,
    emailNote: (r.email_note as string | null) ?? null,
  };
}

export function checkToRow(month: string, c: PlotCheckResult, pullNote: string | null): Record<string, unknown> {
  return {
    check_month: month,
    plant_id: c.plantId,
    checked_at: new Date().toISOString(),
    scene_date: c.sceneDate,
    prev_scene_date: c.prevSceneDate,
    pull_note: [pullNote, c.note].filter(Boolean).join(" · ") || null,
    counts: c.counts,
    rows: c.rows,
    forecast: c.forecast,
  };
}
