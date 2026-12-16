"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { appBaseUrl, parseEmails } from "@/lib/email";
import { todayInBangkok } from "@/lib/format";
import { isPM, PM_ONLY_ERROR } from "@/lib/roles";
import { settingsToRow, type PlotCheckSettings } from "@/lib/plot-check";
import { loadPlotCheckSettings, PLOT_CHECK_NOT_READY, runPlotCheckForPlant, sendPlotCheckEmail } from "@/lib/plot-check-run";

type Result = { ok: true; message: string } | { ok: false; error: string };

async function pmAdmin() {
  const { profile, userId } = await requireSession();
  if (!isPM(profile.role)) return { error: PM_ONLY_ERROR } as const;
  if (serviceKeyStatus() !== "ok") return { error: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel" } as const;
  return { admin: createAdminClient(), userId } as const;
}

/** PM: (pull a new NDVI image and) re-run this round's check for one plant. */
export async function runPlotCheckNow(plantId: string, pull: boolean): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  const { ready, settings } = await loadPlotCheckSettings(g.admin);
  if (!ready) return { ok: false, error: PLOT_CHECK_NOT_READY };
  try {
    const c = await runPlotCheckForPlant(g.admin, plantId, { today: todayInBangkok(), settings, pull, userId: g.userId, deadlineMs: 40_000 });
    revalidatePath("/map/monthly");
    return { ok: true, message: [c.pullNote, `ด่วน ${c.counts.urgent} · เฝ้าดู ${c.counts.watch} · ปกติ ${c.counts.ok}`].filter(Boolean).join(" · ") };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** PM: email this month's result now (to every PM + extra emails). */
export async function emailPlotCheckNow(month: string): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(month)) return { ok: false, error: "รอบไม่ถูกต้อง" };
  const { ready, settings } = await loadPlotCheckSettings(g.admin);
  if (!ready) return { ok: false, error: PLOT_CHECK_NOT_READY };
  const r = await sendPlotCheckEmail(g.admin, month, await appBaseUrl(), settings);
  revalidatePath("/map/monthly");
  if (!r.sent) return { ok: false, error: r.failed.join(" · ") || "ส่งอีเมลไม่สำเร็จ" };
  return { ok: true, message: `ส่งอีเมลแล้ว ${r.sent} คน${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length}` : ""}${r.line === "sent" ? " · ส่ง LINE แล้ว" : ""}` };
}

/** PM: save the day of month and alert thresholds. */
export async function savePlotCheckSettings(s: PlotCheckSettings): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  const okNum = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;
  if (s.checksPerMonth !== 1 && s.checksPerMonth !== 2) return { ok: false, error: "จำนวนรอบต่อเดือนไม่ถูกต้อง" };
  const maxDay = s.checksPerMonth === 2 ? 13 : 28;
  if (!okNum(s.dayOfMonth, 1, maxDay) || !Number.isInteger(s.dayOfMonth)) return { ok: false, error: `วันที่ต้องอยู่ระหว่าง 1–${maxDay}` };
  for (const v of [s.watchDrop, s.urgentDrop, s.watchPeer, s.urgentPeer]) if (!okNum(v, 0.01, 1)) return { ok: false, error: "ค่า NDVI ต้องอยู่ระหว่าง 0.01–1" };
  for (const v of [s.watchLowPct, s.urgentLowPct]) if (!okNum(v, 1, 100)) return { ok: false, error: "% พื้นที่ต่ำต้องอยู่ระหว่าง 1–100" };
  if (s.urgentDrop < s.watchDrop || s.urgentPeer < s.watchPeer || s.urgentLowPct < s.watchLowPct) return { ok: false, error: "เกณฑ์ \"ด่วน\" ต้องไม่น้อยกว่าเกณฑ์ \"เฝ้าดู\"" };
  if (!okNum(s.recentCutDays, 0, 90) || !okNum(s.peerWindowDays, 3, 60) || !okNum(s.cutCycleDays, 20, 365)) return { ok: false, error: "จำนวนวันไม่ถูกต้อง" };
  if (s.extraEmails.trim() && !parseEmails(s.extraEmails)) return { ok: false, error: "อีเมลผู้รับเพิ่มเติมไม่ถูกต้อง" };
  const { error } = await g.admin
    .from("plot_check_settings")
    .upsert({ id: 1, ...settingsToRow(s), updated_by: g.userId, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: /plot_check_settings/.test(error.message) ? PLOT_CHECK_NOT_READY : error.message };
  revalidatePath("/map/monthly");
  return { ok: true, message: "บันทึกเกณฑ์แล้ว" };
}
