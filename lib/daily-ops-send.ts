/**
 * Step 46: who gets the daily operations email, building the map images, sending, and the cron.
 * Step 46c: sent at 07:00 for YESTERDAY, with 2 PDFs attached: the daily activities report and the
 * executive overview (YTD, all plants). Admin / no-money recipients get only the activities PDF without money.
 * Money figures follow the app's roles: PM / ผู้บริหาร / staff see money, Admin gets the version without money,
 * ฝ่ายบัญชี is not sent to by default. Extra (outside) emails get no money unless the PM allows it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { STORAGE_BUCKET } from "@/lib/constants";
import { parseEmails, sendEmail } from "@/lib/email";
import { canSeeAll } from "@/lib/roles";
import type { Role } from "@/lib/types";
import { loadDailyOps, type DailyOps } from "@/lib/daily-ops";
import { buildOpsMapPng } from "@/lib/daily-ops-map";
import { dailyOpsHtml, dailyOpsPrintHtml, dailyOpsSubject, dailyOpsText } from "@/lib/daily-ops-email";
import { renderPdfs, type PdfJob } from "@/lib/html-pdf";
import { makeReportToken } from "@/lib/report-token";

export const DAILY_REPORT_NOT_READY = "ยังไม่ได้รัน SQL ของ step 46 (step46-daily-ops-report.sql) ใน Supabase";
export const DAILY_ROLES: { role: Role; label: string }[] = [
  { role: "owner", label: "Project manager" },
  { role: "executive", label: "ผู้บริหาร" },
  { role: "staff", label: "Plantation staff" },
  { role: "admin", label: "Admin (ไม่เห็นเงิน)" },
  { role: "accounting", label: "ฝ่ายบัญชี (ไม่เห็นเงิน)" },
];

export interface DailyReportSettings {
  enabled: boolean;
  skipEmpty: boolean;
  includeRoles: Role[];
  excludeUserIds: string[];
  extraEmails: string;
  extraWithMoney: boolean;
}

export const DEFAULT_DAILY_SETTINGS: DailyReportSettings = {
  enabled: true,
  skipEmpty: true,
  includeRoles: ["owner", "executive", "staff", "admin"],
  excludeUserIds: [],
  extraEmails: "",
  extraWithMoney: false,
};

export async function loadDailyReportSettings(db: SupabaseClient): Promise<{ ready: boolean; settings: DailyReportSettings }> {
  const { data, error } = await db.from("daily_report_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return { ready: false, settings: DEFAULT_DAILY_SETTINGS };
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    ready: true,
    settings: {
      enabled: r.enabled !== false,
      skipEmpty: r.skip_empty !== false,
      includeRoles: Array.isArray(r.include_roles) ? (r.include_roles as Role[]) : DEFAULT_DAILY_SETTINGS.includeRoles,
      excludeUserIds: Array.isArray(r.exclude_user_ids) ? (r.exclude_user_ids as string[]) : [],
      extraEmails: String(r.extra_emails ?? ""),
      extraWithMoney: r.extra_with_money === true,
    },
  };
}

export interface DailyRecipient {
  userId: string | null;
  name: string;
  email: string;
  role: Role | "extra";
  withMoney: boolean;
}

/** PM / ผู้บริหาร see profit in the executive report; staff and outside emails with money see it without profit. */
const showsProfit = (r: DailyRecipient) => r.role === "owner" || r.role === "executive";

/** Everyone the email goes to (one row per address), with the version each one gets. */
export async function dailyRecipients(admin: SupabaseClient, s: DailyReportSettings): Promise<DailyRecipient[]> {
  const { data: profiles } = await admin.from("profiles").select("id, full_name, role");
  const emailOf = new Map<string, string>();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) if (u.email) emailOf.set(u.id, u.email.toLowerCase());
    if (data.users.length < 200) break;
  }
  const out = new Map<string, DailyRecipient>();
  for (const p of (profiles ?? []) as { id: string; full_name: string; role: Role }[]) {
    if (!s.includeRoles.includes(p.role) || s.excludeUserIds.includes(p.id)) continue;
    const email = emailOf.get(p.id);
    if (!email) continue;
    out.set(email, { userId: p.id, name: p.full_name, email, role: p.role, withMoney: canSeeAll(p.role) });
  }
  for (const email of parseEmails(s.extraEmails) ?? [])
    if (!out.has(email)) out.set(email, { userId: null, name: "", email, role: "extra", withMoney: s.extraWithMoney });
  return [...out.values()];
}

/** People (for the settings screen): who could receive it and in which version. */
export async function dailyPeople(admin: SupabaseClient): Promise<{ id: string; name: string; role: Role; email: string }[]> {
  const all = await dailyRecipients(admin, { ...DEFAULT_DAILY_SETTINGS, includeRoles: ["owner", "executive", "staff", "admin", "accounting"], extraEmails: "" });
  return all.filter((r) => r.userId).map((r) => ({ id: r.userId!, name: r.name, role: r.role as Role, email: r.email }));
}

/** Builds each Plant's map PNG and stores it (public URL, so email apps can show it). */
export async function storeDailyMaps(admin: SupabaseClient, d: DailyOps, baseUrl: string): Promise<Record<string, string>> {
  const urls: Record<string, string> = {};
  const stamp = Date.now().toString(36);
  for (const m of d.maps) {
    try {
      const png = await buildOpsMapPng(m, baseUrl);
      if (!png) continue;
      const path = `daily-report/${d.date}/map-${m.plantId}-${stamp}.png`;
      const { error } = await admin.storage.from(STORAGE_BUCKET).upload(path, png, { contentType: "image/png", upsert: true });
      if (!error) urls[m.plantId] = admin.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
    } catch {
      /* map is optional */
    }
  }
  return urls;
}

export interface SendResult {
  sent: number;
  failed: string[];
  skipped?: string;
  attached?: string;
}

const addDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Sends the report of `date` to everyone (or only `onlyTo`, for a test) with the PDFs attached, and logs it. */
export async function sendDailyOpsReport(
  admin: SupabaseClient,
  o: { date: string; baseUrl: string; onlyTo?: DailyRecipient; force?: boolean; sentBy?: string | null },
): Promise<SendResult> {
  const { ready, settings } = await loadDailyReportSettings(admin);
  if (!ready) return { sent: 0, failed: [DAILY_REPORT_NOT_READY] };
  const d = await loadDailyOps(admin, o.date);
  if (!o.onlyTo && !o.force && settings.skipEmpty && d.empty) return { sent: 0, failed: [], skipped: "ไม่มีงาน การขาย หรือค่าใช้จ่ายของวันนั้น" };

  const mapUrls = await storeDailyMaps(admin, d, o.baseUrl);
  const to = o.onlyTo ? [o.onlyTo] : await dailyRecipients(admin, settings);
  if (!to.length) return { sent: 0, failed: ["ไม่มีผู้รับ (ตรวจบทบาทที่เลือก และอีเมลของผู้ใช้)"] };

  const subject = dailyOpsSubject(d);
  const text = dailyOpsText(d, o.baseUrl);
  const html = {
    money: dailyOpsHtml(d, { withMoney: true, baseUrl: o.baseUrl, mapUrls }),
    plain: dailyOpsHtml(d, { withMoney: false, baseUrl: o.baseUrl, mapUrls }),
  };

  // ---- PDFs: only the versions someone needs
  const need = {
    opsMoney: to.some((r) => r.withMoney),
    opsPlain: to.some((r) => !r.withMoney),
    execProfit: to.some((r) => r.withMoney && showsProfit(r)),
    execPlain: to.some((r) => r.withMoney && !showsProfit(r)),
  };
  const execUrl = async (profit: boolean) => {
    const rt = await makeReportToken(profit);
    return rt ? `${o.baseUrl}/reports/daily-executive?period=ytd&date=${o.date}&bare=1&rt=${rt}` : null;
  };
  const keys: (keyof typeof need)[] = [];
  const jobs: PdfJob[] = [];
  const add = (k: keyof typeof need, job: PdfJob | null) => {
    if (need[k] && job) {
      keys.push(k);
      jobs.push(job);
    }
  };
  add("opsMoney", { html: dailyOpsPrintHtml(d, { withMoney: true, baseUrl: o.baseUrl, mapUrls }) });
  add("opsPlain", { html: dailyOpsPrintHtml(d, { withMoney: false, baseUrl: o.baseUrl, mapUrls }) });
  const ep = need.execProfit ? await execUrl(true) : null;
  const en = need.execPlain ? await execUrl(false) : null;
  add("execProfit", ep ? { url: ep, viewport: { width: 1160, height: 820 } } : null);
  add("execPlain", en ? { url: en, viewport: { width: 1160, height: 820 } } : null);
  const pdfs = await renderPdfs(jobs).catch(() => jobs.map(() => null));
  const pdf: Partial<Record<keyof typeof need, string>> = {};
  keys.forEach((k, i) => {
    if (pdfs[i]) pdf[k] = pdfs[i]!.toString("base64");
  });
  const opsName = `GCB_Daily_Activities_${o.date}.pdf`;
  const execName = `GCB_Executive_YTD_${o.date}.pdf`;
  const attachFor = (r: DailyRecipient) => {
    const list: { filename: string; content: string }[] = [];
    const ops = r.withMoney ? pdf.opsMoney : pdf.opsPlain;
    if (ops) list.push({ filename: opsName, content: ops });
    if (r.withMoney) {
      const ex = showsProfit(r) ? pdf.execProfit : pdf.execPlain;
      if (ex) list.push({ filename: execName, content: ex });
    }
    return list;
  };
  const missing = keys.filter((k) => !pdf[k]);
  const attached = missing.length ? `สร้าง PDF ไม่สำเร็จ ${missing.length} ไฟล์ (ส่งอีเมลโดยไม่มีไฟล์นั้น)` : `แนบ PDF แล้ว`;

  let sent = 0;
  const failed: string[] = [];
  for (const r of to) {
    const res = await sendEmail({ to: [r.email], subject, html: r.withMoney ? html.money : html.plain, text, attachments: attachFor(r) });
    if (res.ok) sent++;
    else failed.push(`${r.email}: ${res.error}`);
    await new Promise((x) => setTimeout(x, 600)); // Resend ~2 emails/second
  }
  if (!o.onlyTo) {
    await admin.from("daily_report_sends").upsert({
      report_date: o.date,
      sent_at: sent ? new Date().toISOString() : null,
      sent,
      failed,
      recipients: to.map((r) => ({ email: r.email, money: r.withMoney })),
      map_urls: mapUrls,
      note: `${o.sentBy ? "ส่งจากหน้าอีเมลรายงาน" : "ส่งอัตโนมัติ 07:00"} · ${attached}`,
      sent_by: o.sentBy ?? null,
      updated_at: new Date().toISOString(),
    });
  }
  return { sent, failed, attached };
}

/** Cron 07:00 Bangkok: send YESTERDAY's report once. */
export async function runDailyOpsCron(admin: SupabaseClient, today: string, baseUrl: string): Promise<Record<string, unknown>> {
  const { ready, settings } = await loadDailyReportSettings(admin);
  if (!ready) return { skipped: "step46 SQL not run" };
  const date = addDay(today, -1);
  if (!settings.enabled) {
    // step 62b: say so in "ประวัติการส่ง" instead of skipping silently (never overwrites a send)
    await admin
      .from("daily_report_sends")
      .upsert({ report_date: date, sent_at: null, note: "อัตโนมัติ 07:00: ข้าม เพราะปิด \"ส่งอัตโนมัติ\" ไว้ในหน้าตั้งค่า", updated_at: new Date().toISOString() }, { onConflict: "report_date", ignoreDuplicates: true })
      .then(() => undefined, () => undefined);
    return { skipped: "disabled" };
  }
  const { data: log } = await admin.from("daily_report_sends").select("sent_at").eq("report_date", date).maybeSingle();
  // Step 49e: a send made DURING that day (e.g. "ส่งให้ทุกคนตอนนี้" in the afternoon) does not count:
  // the full report still goes out the next morning. Only a send after the day ended blocks a repeat.
  const sentAt = (log as { sent_at: string | null } | null)?.sent_at;
  if (sentAt && Date.parse(sentAt) >= Date.parse(`${today}T00:00:00+07:00`)) return { skipped: `already sent for ${date}` };
  // log first, so a run cut off by the time limit still shows up in "ประวัติการส่ง"
  await admin.from("daily_report_sends").upsert({ report_date: date, sent_at: null, note: "กำลังส่งอัตโนมัติ 07:00… (ถ้าค้างที่ข้อความนี้ = ทำงานเกินเวลา ส่งไม่ครบ)", updated_at: new Date().toISOString() });
  const r = await sendDailyOpsReport(admin, { date, baseUrl });
  if (r.skipped || (!r.sent && r.failed.length))
    await admin.from("daily_report_sends").upsert({ report_date: date, sent_at: null, note: `อัตโนมัติ 07:00: ${r.skipped ?? `ส่งไม่สำเร็จ · ${r.failed.join(" · ")}`}`.slice(0, 500), updated_at: new Date().toISOString() });
  return { date, ...r };
}
