"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { appBaseUrl, parseEmails } from "@/lib/email";
import { isPM, PM_ONLY_ERROR, ROLES } from "@/lib/roles";
import { MONTH_RE } from "@/lib/monthly-summary";
import { loadMonthlySettings, MONTHLY_NOT_READY, sendMonthlySummary, type MonthlySettings } from "@/lib/monthly-summary-send";

type Result = { ok: true; message: string } | { ok: false; error: string };

async function pmAdmin() {
  const session = await requireSession();
  if (!isPM(session.profile.role)) return { error: PM_ONLY_ERROR } as const;
  if (serviceKeyStatus() !== "ok") return { error: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel" } as const;
  return { admin: createAdminClient(), session } as const;
}

export async function saveMonthlySettings(s: MonthlySettings): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  const { ready } = await loadMonthlySettings(g.admin);
  if (!ready) return { ok: false, error: MONTHLY_NOT_READY };
  if (s.extraEmails.trim() && parseEmails(s.extraEmails) === null) return { ok: false, error: "อีเมลเพิ่มเติมไม่ถูกต้อง (คั่นด้วย ,)" };
  const { error } = await g.admin.from("monthly_report_settings").upsert({
    id: 1,
    enabled: !!s.enabled,
    include_roles: s.includeRoles.filter((r) => ROLES.includes(r)),
    extra_emails: (parseEmails(s.extraEmails) ?? []).join(", "),
    updated_by: g.session.userId,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/monthly-report");
  return { ok: true, message: "บันทึกแล้ว" };
}

export async function sendMonthlyTest(month: string): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  if (!MONTH_RE.test(month)) return { ok: false, error: "เดือนไม่ถูกต้อง" };
  const { profile, email } = g.session;
  if (!email) return { ok: false, error: "ไม่พบอีเมลของบัญชีนี้" };
  const r = await sendMonthlySummary(g.admin, { month, baseUrl: await appBaseUrl(), onlyTo: { name: profile.full_name, email, role: profile.role } });
  if (!r.sent) return { ok: false, error: r.failed.join(" · ") || "ส่งไม่สำเร็จ" };
  return { ok: true, message: `ส่งทดสอบถึง ${email} แล้ว · ${r.attached}` };
}

export async function sendMonthlyNow(month: string): Promise<Result> {
  const g = await pmAdmin();
  if ("error" in g) return { ok: false, error: g.error ?? PM_ONLY_ERROR };
  if (!MONTH_RE.test(month)) return { ok: false, error: "เดือนไม่ถูกต้อง" };
  const r = await sendMonthlySummary(g.admin, { month, baseUrl: await appBaseUrl(), sentBy: g.session.userId });
  revalidatePath("/monthly-report");
  if (!r.sent) return { ok: false, error: r.failed.join(" · ") || "ส่งไม่สำเร็จ" };
  return { ok: true, message: `ส่งแล้ว ${r.sent} คน · ${r.attached}${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length}: ${r.failed.join(" · ")}` : ""}` };
}
