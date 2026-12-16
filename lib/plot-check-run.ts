import type { SupabaseClient } from "@supabase/supabase-js";
import { emailButton, emailLayout, escapeHtml, parseEmails, sendEmail } from "@/lib/email";
import { lineConfig, pushLine } from "@/lib/line";
import { loadLineLink } from "@/lib/delivery-line";
import { ndviConfigured } from "@/lib/ndvi-server";
import { pullNdviForPlant } from "@/lib/ndvi-pull";
import {
  addDays,
  checkToRow,
  computePlotCheck,
  emptyCounts,
  periodLabel,
  periodOf,
  monthOf,
  parsePlotCheckSettings,
  parseStoredCheck,
  shortThai,
  type PlotCheckSettings,
  type StoredCheck,
} from "@/lib/plot-check";

/** Step 44: server-only parts of the monthly plot check (pull, store, email, cron). */

export const PLOT_CHECK_NOT_READY = "ยังไม่ได้รัน SQL ของ step 44 (step44-plot-checks.sql) ใน Supabase";

export async function loadPlotCheckSettings(db: SupabaseClient): Promise<{ ready: boolean; settings: PlotCheckSettings }> {
  const { data, error } = await db.from("plot_check_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return { ready: false, settings: parsePlotCheckSettings(null) };
  return { ready: true, settings: parsePlotCheckSettings(data as Record<string, unknown> | null) };
}

/** Plants that have at least one plot with a drawn boundary. */
export async function plantsWithBoundaries(db: SupabaseClient): Promise<string[]> {
  const { data } = await db.from("sub_plots").select("plant_id").not("boundary", "is", null).limit(5000);
  return [...new Set(((data ?? []) as { plant_id: string }[]).map((r) => r.plant_id))];
}

/**
 * Pull a fresh NDVI image (optional, skipped when the newest one is under `freshDays` old), compute and store this month's check.
 * `admin` = service client.
 */
export async function runPlotCheckForPlant(
  admin: SupabaseClient,
  plantId: string,
  opts: { today: string; settings: PlotCheckSettings; pull: boolean; userId: string | null; freshDays?: number; deadlineMs?: number },
): Promise<StoredCheck> {
  let pullNote: string | null = null;
  if (opts.pull) {
    const { data: latest } = await admin.from("ndvi_scenes").select("scene_date").eq("plant_id", plantId).order("scene_date", { ascending: false }).limit(1);
    const last = latest?.[0]?.scene_date ? String(latest[0].scene_date).slice(0, 10) : null;
    const freshDays = opts.freshDays ?? 0;
    if (!ndviConfigured()) pullNote = "ไม่ได้ดึงภาพใหม่: ยังไม่ได้ตั้งค่า CDSE ใน Vercel";
    else if (last && freshDays > 0 && last >= addDays(opts.today, -freshDays)) pullNote = `ใช้ภาพล่าสุด ${shortThai(last)} (ยังใหม่อยู่)`;
    else {
      const r = await pullNdviForPlant(admin, plantId, opts.userId, { deadlineMs: opts.deadlineMs ?? 30_000, maxTries: 4 });
      if (!r.ok) pullNote = `ดึงภาพใหม่ไม่สำเร็จ: ${r.error}${last ? ` · ใช้ภาพ ${shortThai(last)}` : ""}`;
      else if (r.skipped) pullNote = r.message;
      else pullNote = `ดึงภาพใหม่แล้ว (ภาพวันที่ ${shortThai(r.date)}, ไม่มีเมฆ ${Math.round(r.validRatio * 100)}%)`;
    }
  }
  const result = await computePlotCheck(admin, plantId, opts.today, opts.settings);
  const month = periodOf(opts.today, opts.settings) ?? monthOf(opts.today);
  const { data, error } = await admin
    .from("plot_checks")
    .upsert({ ...checkToRow(month, result, pullNote), emailed_at: null, email_note: null }, { onConflict: "check_month,plant_id" })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message ?? "บันทึกผลเช็กไม่สำเร็จ");
  return parseStoredCheck(data as Record<string, unknown>);
}

async function recipientEmails(admin: SupabaseClient, settings: PlotCheckSettings): Promise<string[]> {
  const out = new Set<string>();
  const { data: owners } = await admin.from("profiles").select("id").eq("role", "owner");
  for (const o of (owners ?? []) as { id: string }[]) {
    try {
      const { data: u } = await admin.auth.admin.getUserById(o.id);
      if (u?.user?.email) out.add(u.user.email.toLowerCase());
    } catch {
      /* skip */
    }
  }
  for (const e of parseEmails(settings.extraEmails) ?? []) out.add(e);
  return [...out];
}

const nd = (v: number | null) => (v === null ? "—" : v.toFixed(2));
const tons = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 0 });

export function plotCheckEmailHtml(month: string, checks: StoredCheck[], plantName: Map<string, string>, baseUrl: string): { subject: string; html: string; text: string } {
  const total = emptyCounts();
  for (const c of checks) for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += c.counts[k] ?? 0;
  const subject = `เช็กแปลง${periodLabel(month)}: ด่วน ${total.urgent} · เฝ้าดู ${total.watch} แปลง`;
  const tile = (n: number, label: string, bg: string, fg: string) =>
    `<td style="padding:4px"><div style="background:${bg};color:${fg};border-radius:10px;padding:8px 10px"><div style="font-size:22px;font-weight:700">${n}</div><div style="font-size:12px">${label}</div></div></td>`;
  let body = `<h2 style="margin:0 0 4px;font-size:18px">🔔 เช็กแปลง${escapeHtml(periodLabel(month))}</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px"><tr>${tile(total.urgent, "ต้องดูด่วน", "#fde8e6", "#9b2c1f")}${tile(total.watch, "เฝ้าดู", "#fff3d6", "#8a5a00")}${tile(total.ok, "ปกติ", "#e3f3e5", "#256b31")}${tile(total.cut, "เพิ่งตัด", "#f1f5f9", "#475569")}</tr></table>`;

  for (const c of checks) {
    const name = plantName.get(c.plantId) ?? "";
    body += `<h3 style="margin:18px 0 4px;font-size:16px">${escapeHtml(name)}</h3><div style="font-size:12px;color:#64748b">ภาพดาวเทียม ${escapeHtml(shortThai(c.sceneDate))}${c.prevSceneDate ? ` เทียบ ${escapeHtml(shortThai(c.prevSceneDate))}` : ""}${c.pullNote ? ` · ${escapeHtml(c.pullNote)}` : ""}</div>`;
    const urgent = c.rows.filter((r) => r.status === "urgent");
    const watch = c.rows.filter((r) => r.status === "watch");
    if (urgent.length) {
      body += `<div style="margin:10px 0 4px;font-weight:700">🔴 ต้องดูด่วน</div><table width="100%" cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-size:13px">
<tr style="color:#64748b;text-align:left"><th align="left">แปลง</th><th align="left">NDVI</th><th align="left">เหตุผล</th></tr>`;
      for (const r of urgent)
        body += `<tr style="border-top:1px solid #e2e8f0"><td><b>${escapeHtml(r.name)}</b></td><td>${r.prevNdvi !== null ? `${nd(r.prevNdvi)} → ` : ""}<b style="color:#b3261e">${nd(r.ndvi)}</b></td><td>${escapeHtml(r.reasons.join(" · "))}</td></tr>`;
      body += `</table>`;
    }
    if (watch.length)
      body += `<div style="margin:10px 0 4px;font-weight:700">🟡 เฝ้าดู</div><div style="font-size:13px">${watch
        .map((r) => `${escapeHtml(r.name)}${r.delta !== null && r.delta < 0 ? ` (${r.delta.toFixed(2)})` : ""}`)
        .join(" · ")}</div>`;
    if (!urgent.length && !watch.length) body += `<div style="margin:8px 0;font-size:13px;color:#256b31">✅ ไม่มีแปลงที่ต้องเตือน</div>`;
    const f = c.forecast;
    if (f && f.plots.length)
      body += `<div style="margin:10px 0 4px;font-weight:700">📦 คาดการณ์รอบตัด 30 วันข้างหน้า</div><div style="font-size:13px">ครบรอบ ${f.plots.length} แปลง · ${tons(f.rai)} ไร่${
        f.tons > 0 ? ` → คาดได้ประมาณ <b>${tons(f.tons)} ตัน</b>` : ""
      }${f.avgTpr !== null ? ` (เฉลี่ย ${f.avgTpr.toFixed(1)} ตัน/ไร่ จากการตัด ${f.cuts} ครั้งที่ผ่านมา)` : " (ยังไม่มีข้อมูลตัน/ไร่ ต้องระบุไร่ที่ตัดในใบส่งมอบ)"}</div>`;
    const notes: string[] = [];
    if (c.counts.cut) notes.push(`เพิ่งตัด ${c.counts.cut} แปลง (ไม่นับเป็นปัญหา)`);
    if (c.counts.nodata) notes.push(`เมฆมาก/ไม่มีข้อมูล ${c.counts.nodata} แปลง`);
    if (notes.length) body += `<div style="margin-top:6px;font-size:12px;color:#64748b">${escapeHtml(notes.join(" · "))}</div>`;
  }
  const url = `${baseUrl}/map/monthly?month=${month}`;
  body += `<p style="margin:18px 0 6px;text-align:center">${emailButton(url, "เปิดหน้าเช็กแปลง")}</p>`;
  const text = `${subject}\n${url}`;
  return { subject, html: emailLayout(subject, body), text };
}

/** Emails this round's checks (all plants) to every PM + extra emails, and posts to LINE when the bot is set up. */
export async function sendPlotCheckEmail(admin: SupabaseClient, month: string, baseUrl: string, settings: PlotCheckSettings): Promise<{ sent: number; failed: string[]; line: string }> {
  const [{ data: rows }, { data: plants }] = await Promise.all([
    admin.from("plot_checks").select("*").eq("check_month", month),
    admin.from("plants").select("id, name, source").order("code"),
  ]);
  const checks = ((rows ?? []) as Record<string, unknown>[]).map(parseStoredCheck);
  if (!checks.length) return { sent: 0, failed: ["ยังไม่มีผลเช็กของเดือนนี้"], line: "skip" };
  const plantName = new Map(((plants ?? []) as { id: string; name: string; source: string | null }[]).map((p) => [p.id, p.source || p.name]));
  const order = [...plantName.keys()];
  checks.sort((a, b) => order.indexOf(a.plantId) - order.indexOf(b.plantId));
  const mail = plotCheckEmailHtml(month, checks, plantName, baseUrl);

  const to = await recipientEmails(admin, settings);
  const failed: string[] = [];
  let sent = 0;
  for (const addr of to) {
    const r = await sendEmail({ to: [addr], subject: mail.subject, html: mail.html, text: mail.text });
    if (r.ok) sent++;
    else failed.push(`${addr}: ${r.error}`);
    await new Promise((res) => setTimeout(res, 600)); // Resend ~2 emails/second
  }
  if (!to.length) failed.push("ไม่พบอีเมลของ Project manager");

  let line = "skip";
  if (lineConfig().hasToken) {
    const link = await loadLineLink();
    if (link.groupId) {
      const r = await pushLine(link.groupId, [{ type: "text", text: `${mail.subject}\n${baseUrl}/map/monthly?month=${month}` }]);
      line = r.ok ? "sent" : r.error;
    }
  }
  const note = failed.length ? `ส่งได้ ${sent} · ไม่สำเร็จ: ${failed.join("; ")}` : `ส่งอีเมลแล้ว ${sent} คน`;
  await admin.from("plot_checks").update({ emailed_at: new Date().toISOString(), email_note: note }).eq("check_month", month);
  return { sent, failed, line };
}

/**
 * Daily cron (07:15 Bangkok). From each check day (1 and 16 by default): pull + check each plant (one or two per run, so a slow
 * satellite request never hits the 60 s limit), then email once every plant has its check. Later runs that month do nothing.
 */
export async function runMonthlyPlotCheckCron(admin: SupabaseClient, today: string, baseUrl: string): Promise<Record<string, unknown>> {
  const started = Date.now();
  const { ready, settings } = await loadPlotCheckSettings(admin);
  if (!ready) return { skipped: "step44 SQL not run" };
  if (!settings.enabled) return { skipped: "disabled" };
  const month = periodOf(today, settings);
  if (!month) return { skipped: `waiting for day ${settings.dayOfMonth}` };
  const sinceStart = Number(today.slice(8, 10)) - Number(month.slice(8, 10));

  const plantIds = await plantsWithBoundaries(admin);
  if (!plantIds.length) return { skipped: "no plots with boundaries" };
  const { data: existing } = await admin.from("plot_checks").select("plant_id, emailed_at").eq("check_month", month);
  const done = new Map(((existing ?? []) as { plant_id: string; emailed_at: string | null }[]).map((r) => [r.plant_id, r.emailed_at]));
  if ([...done.values()].some(Boolean)) return { skipped: "already sent this round" };

  const out: Record<string, unknown> = { month };
  const checked: string[] = [];
  // Waited 5+ days past the check day: stop trying for new images, just use what's stored.
  const pull = sinceStart < 5;
  for (const id of plantIds) {
    if (done.has(id)) continue;
    if (Date.now() - started > 25_000) break; // next run (tomorrow) continues
    try {
      await runPlotCheckForPlant(admin, id, { today, settings, pull, userId: null, freshDays: 5, deadlineMs: 25_000 });
      checked.push(id);
      done.set(id, null);
    } catch (e) {
      out[`error_${id}`] = e instanceof Error ? e.message : String(e);
    }
  }
  out.checked = checked.length;
  if (plantIds.every((id) => done.has(id)) || (!pull && done.size > 0)) out.email = await sendPlotCheckEmail(admin, month, baseUrl, settings);
  else out.email = "waiting for the remaining plants (next run)";
  return out;
}
