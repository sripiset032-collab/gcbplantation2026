"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { appBaseUrl, emailButton, emailConfig, emailLayout, escapeHtml, parseEmails, sendEmail } from "@/lib/email";
import { NO_PERMISSION, thaiDbError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { isPM } from "@/lib/roles";

export type SaveSettingsResult = { ok: true; admin_email: string; cc_email: string } | { ok: false; error: string };

export async function saveEmailSettings(input: { admin_email: string; cc_email: string }): Promise<SaveSettingsResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่แก้ไขการตั้งค่าได้" };

  const to = parseEmails(input.admin_email);
  const cc = parseEmails(input.cc_email);
  if (!to || to.length === 0) return { ok: false, error: "กรุณากรอกอีเมลฝ่ายบัญชีให้ถูกต้อง (หลายอีเมลคั่นด้วยเครื่องหมาย ,)" };
  if (!cc) return { ok: false, error: "อีเมล CC ไม่ถูกต้อง (หลายอีเมลคั่นด้วยเครื่องหมาย ,)" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .update({ admin_email: to.join(", "), cc_email: cc.length ? cc.join(", ") : null })
    .eq("id", 1)
    .select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath("/settings");
  return { ok: true, admin_email: to.join(", "), cc_email: cc.join(", ") };
}

export type TestEmailResult = { ok: true; to: string[]; cc: string[] } | { ok: false; error: string };

export async function sendTestEmail(): Promise<TestEmailResult> {
  const { profile, email } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };

  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("admin_email, cc_email").eq("id", 1).maybeSingle<{ admin_email: string | null; cc_email: string | null }>();
  const to = parseEmails(data?.admin_email) ?? [];
  const cc = (parseEmails(data?.cc_email) ?? []).filter((e) => !to.includes(e));
  if (!to.length) return { ok: false, error: "กรุณาบันทึกอีเมลฝ่ายบัญชีก่อนทดสอบ" };

  const base = await appBaseUrl();
  const sentAt = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date());
  const { from } = emailConfig();
  const body = `
<h1 style="margin:0 0 12px;font-size:22px;color:#0f172a">ทดสอบส่งอีเมลสำเร็จ ✅</h1>
<p style="margin:0 0 12px;font-size:15px;line-height:1.7">ถ้าคุณเห็นอีเมลนี้ แปลว่าระบบ GCB Plantation ส่งอีเมลแจ้งเตือนการส่งมอบและสถานะ PO ถึงคุณได้แล้ว</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.8;color:#334155">
<tr><td style="color:#64748b;padding-right:16px">ผู้ทดสอบ</td><td>${escapeHtml(profile.full_name || email)}</td></tr>
<tr><td style="color:#64748b;padding-right:16px">เวลา</td><td>${escapeHtml(sentAt)}</td></tr>
<tr><td style="color:#64748b;padding-right:16px">ผู้ส่ง</td><td>${escapeHtml(from)}</td></tr>
</table>
<div style="margin-top:20px">${emailButton(`${base}/deliveries`, "เปิดหน้า ส่งมอบลูกค้า & PO")}</div>`;

  const result = await sendEmail({
    to,
    cc,
    subject: "[GCB] ทดสอบส่งอีเมลจากระบบ GCB Plantation",
    html: emailLayout("ทดสอบส่งอีเมล", body),
    text: `ทดสอบส่งอีเมลสำเร็จ\nผู้ทดสอบ: ${profile.full_name || email}\nเวลา: ${sentAt}`,
  });
  return result.ok ? { ok: true, to, cc } : result;
}

export interface DocumentSettingsInput {
  company_name_th: string;
  company_name_en: string;
  bank_name: string;
  bank_branch: string;
  bank_account_no: string;
  bank_account_name: string;
  payment_terms_days: number;
}

export async function saveDocumentSettings(input: DocumentSettingsInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่แก้ไขการตั้งค่าได้" };
  if (!input.company_name_th.trim()) return { ok: false, error: "กรุณากรอกชื่อบริษัท (ภาษาไทย)" };
  const days = Math.round(input.payment_terms_days);
  if (!Number.isFinite(days) || days < 0 || days > 365) return { ok: false, error: "จำนวนวันกำหนดชำระต้องอยู่ระหว่าง 0–365" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_settings")
    .update({
      company_name_th: input.company_name_th.trim(),
      company_name_en: input.company_name_en.trim(),
      bank_name: input.bank_name.trim(),
      bank_branch: input.bank_branch.trim(),
      bank_account_no: input.bank_account_no.trim(),
      bank_account_name: input.bank_account_name.trim(),
      payment_terms_days: days,
    })
    .eq("id", 1)
    .select("id");
  if (error) return { ok: false, error: error.message.includes("document_settings") ? "ยังไม่ได้รันไฟล์ SQL ขั้นที่ 9 ใน Supabase" : thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath("/settings");
  revalidatePath("/deliveries");
  return { ok: true };
}
