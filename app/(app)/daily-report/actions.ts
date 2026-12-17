"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { appBaseUrl, parseEmails } from "@/lib/email";
import { todayInBangkok } from "@/lib/format";
import { canSeeAll, isPM, PM_ONLY_ERROR, ROLES } from "@/lib/roles";
import { DAILY_REPORT_NOT_READY, loadDailyReportSettings, sendDailyOpsReport, type DailyReportSettings } from "@/lib/daily-ops-send";

type Result = { ok: true; message: string } | { ok: false; error: string };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function pmAdmin() {
  const session = await requireSession();
  if (!isPM(session.profile.role)) return { error: PM_ONLY_ERROR } as const;
  if (serviceKeyStatus() !== "ok") return { error: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel" } as const;
  return { admin: createAdminClient(), session } as const;
}

export async function saveDailyReportSettings(s: DailyReportSettings): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  const { ready } = await loadDailyReportSettings(g.admin);
  if (!ready) return { ok: false, error: DAILY_REPORT_NOT_READY };
  const bad = s.extraEmails.trim() && parseEmails(s.extraEmails) === null;
  if (bad) return { ok: false, error: "อีเมลเพิ่มเติมไม่ถูกต้อง (คั่นด้วย ,)" };
  const { error } = await g.admin.from("daily_report_settings").upsert({
    id: 1,
    enabled: !!s.enabled,
    skip_empty: !!s.skipEmpty,
    include_roles: s.includeRoles.filter((r) => ROLES.includes(r)),
    exclude_user_ids: s.excludeUserIds.filter((x) => /^[0-9a-f-]{36}$/i.test(x)),
    extra_emails: (parseEmails(s.extraEmails) ?? []).join(", "),
    extra_with_money: !!s.extraWithMoney,
    updated_by: g.session.userId,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/daily-report");
  return { ok: true, message: "บันทึกแล้ว" };
}

/** Sends the report of `date` only to me (my own version: with or without money). */
export async function sendDailyReportTest(date: string): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  if (!DATE_RE.test(date) || date > todayInBangkok()) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
  const { profile, email, userId } = g.session;
  if (!email) return { ok: false, error: "ไม่พบอีเมลของบัญชีนี้" };
  const r = await sendDailyOpsReport(g.admin, {
    date,
    baseUrl: await appBaseUrl(),
    onlyTo: { userId, name: profile.full_name, email, role: profile.role, withMoney: canSeeAll(profile.role) },
  });
  if (!r.sent) return { ok: false, error: r.failed.join(" · ") || "ส่งไม่สำเร็จ" };
  return { ok: true, message: `ส่งทดสอบถึง ${email} แล้ว${r.attached ? ` · ${r.attached}` : ""}` };
}

/** Sends the report of `date` to everyone now (even if it was sent before). */
export async function sendDailyReportNow(date: string): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  if (!DATE_RE.test(date) || date > todayInBangkok()) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
  const r = await sendDailyOpsReport(g.admin, { date, baseUrl: await appBaseUrl(), force: true, sentBy: g.session.userId });
  revalidatePath("/daily-report");
  if (!r.sent) return { ok: false, error: r.failed.join(" · ") || "ส่งไม่สำเร็จ" };
  return { ok: true, message: `ส่งแล้ว ${r.sent} คน${r.attached ? ` · ${r.attached}` : ""}${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length}: ${r.failed.join(" · ")}` : ""}` };
}

/** Step 49d: settings card — save, then send the report of `date` to everyone right away. */
export async function saveDailyReportNow(s: DailyReportSettings, date: string): Promise<Result> {
  const saved = await saveDailyReportSettings(s);
  if (!saved.ok) return saved;
  const r = await sendDailyReportNow(date);
  revalidatePath("/settings");
  return r;
}
