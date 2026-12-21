/**
 * Step 56: who gets the monthly summary, sending (PDF + 2 CSV attached) and the cron on the 1st of each month.
 * Works before the step 56 SQL is run (default recipients: Project manager + ฝ่ายบัญชี, no send log).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseEmails, sendEmail } from "@/lib/email";
import { renderPdfs } from "@/lib/html-pdf";
import type { Role } from "@/lib/types";
import { loadMonthSummary, shiftMonth } from "@/lib/monthly-summary";
import { monthDeliveriesCsv, monthEmailHtml, monthExpensesCsv, monthPrintHtml, monthSubject, monthText } from "@/lib/monthly-summary-email";

export const MONTHLY_NOT_READY = "ยังไม่ได้รัน SQL ของ step 56 (step56-monthly-summary.sql) ใน Supabase — ระบบยังส่งได้ (ส่งให้ PM + ฝ่ายบัญชี) แต่ตั้งค่าผู้รับไม่ได้";

export interface MonthlySettings {
  enabled: boolean;
  includeRoles: Role[];
  extraEmails: string;
}

export const DEFAULT_MONTHLY_SETTINGS: MonthlySettings = { enabled: true, includeRoles: ["owner", "accounting"], extraEmails: "" };

export async function loadMonthlySettings(db: SupabaseClient): Promise<{ ready: boolean; settings: MonthlySettings }> {
  const { data, error } = await db.from("monthly_report_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return { ready: false, settings: DEFAULT_MONTHLY_SETTINGS };
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    ready: true,
    settings: {
      enabled: r.enabled !== false,
      includeRoles: Array.isArray(r.include_roles) ? (r.include_roles as Role[]) : DEFAULT_MONTHLY_SETTINGS.includeRoles,
      extraEmails: String(r.extra_emails ?? ""),
    },
  };
}

export interface MonthlyRecipient {
  name: string;
  email: string;
  role: Role | "extra";
}

export async function monthlyRecipients(admin: SupabaseClient, s: MonthlySettings): Promise<MonthlyRecipient[]> {
  const { data: profiles } = await admin.from("profiles").select("id, full_name, role");
  const emailOf = new Map<string, string>();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) if (u.email) emailOf.set(u.id, u.email.toLowerCase());
    if (data.users.length < 200) break;
  }
  const out = new Map<string, MonthlyRecipient>();
  for (const p of (profiles ?? []) as { id: string; full_name: string; role: Role }[]) {
    if (!s.includeRoles.includes(p.role)) continue;
    const email = emailOf.get(p.id);
    if (email) out.set(email, { name: p.full_name, email, role: p.role });
  }
  for (const email of parseEmails(s.extraEmails) ?? []) if (!out.has(email)) out.set(email, { name: "", email, role: "extra" });
  return [...out.values()];
}

export interface MonthlySendResult {
  sent: number;
  failed: string[];
  attached: string;
}

/** Sends the summary of `month` (YYYY-MM) to everyone, or only to `onlyTo` (test). */
export async function sendMonthlySummary(
  admin: SupabaseClient,
  o: { month: string; baseUrl: string; onlyTo?: MonthlyRecipient; sentBy?: string | null; auto?: boolean },
): Promise<MonthlySendResult> {
  const { ready, settings } = await loadMonthlySettings(admin);
  const s = await loadMonthSummary(admin, o.month);
  const to = o.onlyTo ? [o.onlyTo] : await monthlyRecipients(admin, settings);
  if (!to.length) return { sent: 0, failed: ["ไม่มีผู้รับ (ตรวจบทบาทที่เลือก และอีเมลของผู้ใช้)"], attached: "" };

  const [pdf] = await renderPdfs([{ html: monthPrintHtml(s, { baseUrl: o.baseUrl }) }]).catch(() => [null]);
  const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64");
  const attachments = [
    ...(pdf ? [{ filename: `GCB_Monthly_Summary_${o.month}.pdf`, content: pdf.toString("base64") }] : []),
    { filename: `GCB_Sales_${o.month}.csv`, content: b64(monthDeliveriesCsv(s)) },
    { filename: `GCB_Expenses_${o.month}.csv`, content: b64(monthExpensesCsv(s)) },
  ];
  const attached = pdf ? "แนบ PDF + CSV 2 ไฟล์" : "สร้าง PDF ไม่สำเร็จ (แนบเฉพาะ CSV)";
  const subject = monthSubject(s);
  const html = monthEmailHtml(s, { baseUrl: o.baseUrl });
  const text = monthText(s, o.baseUrl);

  let sent = 0;
  const failed: string[] = [];
  for (const r of to) {
    const res = await sendEmail({ to: [r.email], subject, html, text, attachments });
    if (res.ok) sent++;
    else failed.push(`${r.email}: ${res.error}`);
    await new Promise((x) => setTimeout(x, 600)); // Resend ~2 emails/second
  }
  if (!o.onlyTo && ready)
    await admin.from("monthly_report_sends").upsert({
      report_month: `${o.month}-01`,
      sent_at: sent ? new Date().toISOString() : null,
      sent,
      failed,
      recipients: to.map((r) => r.email),
      note: `${o.auto ? "ส่งอัตโนมัติวันที่ 1" : "ส่งจากหน้าสรุปรายเดือน"} · ${attached}`,
      sent_by: o.sentBy ?? null,
      updated_at: new Date().toISOString(),
    });
  return { sent, failed, attached };
}

/** Cron on the 1st (08:00 Bangkok): send LAST month's summary once. */
export async function runMonthlyCron(admin: SupabaseClient, today: string, baseUrl: string): Promise<Record<string, unknown>> {
  const { ready, settings } = await loadMonthlySettings(admin);
  if (!settings.enabled) return { skipped: "disabled" };
  const month = shiftMonth(today.slice(0, 7), -1);
  if (ready) {
    const { data } = await admin.from("monthly_report_sends").select("sent_at, note").eq("report_month", `${month}-01`).maybeSingle();
    const row = data as { sent_at: string | null; note: string } | null;
    if (row?.sent_at && row.note.startsWith("ส่งอัตโนมัติ")) return { skipped: `already sent for ${month}` };
  }
  const r = await sendMonthlySummary(admin, { month, baseUrl, auto: true });
  return { month, ...r };
}
