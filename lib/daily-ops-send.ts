/**
 * Step 46: who gets the daily operations email, building the map images, sending, and the 19:00 cron.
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
import { dailyOpsHtml, dailyOpsSubject, dailyOpsText } from "@/lib/daily-ops-email";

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
}

/** Sends the report of `date` to everyone (or only `onlyTo`, for a test) and logs it. */
export async function sendDailyOpsReport(
  admin: SupabaseClient,
  o: { date: string; baseUrl: string; onlyTo?: DailyRecipient; force?: boolean; sentBy?: string | null },
): Promise<SendResult> {
  const { ready, settings } = await loadDailyReportSettings(admin);
  if (!ready) return { sent: 0, failed: [DAILY_REPORT_NOT_READY] };
  const d = await loadDailyOps(admin, o.date);
  if (!o.onlyTo && !o.force && settings.skipEmpty && d.empty) return { sent: 0, failed: [], skipped: "วันนี้ไม่มีงาน การขาย หรือค่าใช้จ่าย" };

  const mapUrls = await storeDailyMaps(admin, d, o.baseUrl);
  const to = o.onlyTo ? [o.onlyTo] : await dailyRecipients(admin, settings);
  if (!to.length) return { sent: 0, failed: ["ไม่มีผู้รับ (ตรวจบทบาทที่เลือก และอีเมลของผู้ใช้)"] };

  const subject = dailyOpsSubject(d);
  const text = dailyOpsText(d, o.baseUrl);
  const html = {
    money: dailyOpsHtml(d, { withMoney: true, baseUrl: o.baseUrl, mapUrls }),
    plain: dailyOpsHtml(d, { withMoney: false, baseUrl: o.baseUrl, mapUrls }),
  };
  let sent = 0;
  const failed: string[] = [];
  for (const r of to) {
    const res = await sendEmail({ to: [r.email], subject, html: r.withMoney ? html.money : html.plain, text });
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
      note: o.sentBy ? "ส่งจากหน้าอีเมลรายงาน" : "ส่งอัตโนมัติ",
      sent_by: o.sentBy ?? null,
      updated_at: new Date().toISOString(),
    });
  }
  return { sent, failed };
}

/** Cron 19:00 Bangkok: send today's report once. */
export async function runDailyOpsCron(admin: SupabaseClient, today: string, baseUrl: string): Promise<Record<string, unknown>> {
  const { ready, settings } = await loadDailyReportSettings(admin);
  if (!ready) return { skipped: "step46 SQL not run" };
  if (!settings.enabled) return { skipped: "disabled" };
  const { data: log } = await admin.from("daily_report_sends").select("sent_at").eq("report_date", today).maybeSingle();
  if ((log as { sent_at: string | null } | null)?.sent_at) return { skipped: "already sent today" };
  const r = await sendDailyOpsReport(admin, { date: today, baseUrl });
  return { today, ...r };
}
