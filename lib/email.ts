import { headers } from "next/headers";

/**
 * Email via Resend's REST API (https://resend.com/docs/api-reference/emails/send-email).
 * Plain fetch, so no extra npm package is needed.
 */
const RESEND_API = process.env.RESEND_API_URL || "https://api.resend.com";
export const DEFAULT_FROM = "GCB Plantation <onboarding@resend.dev>";
const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

export type EmailResult = { ok: true; id: string } | { ok: false; error: string };

export interface EmailConfig {
  hasKey: boolean;
  from: string;
  usesTestSender: boolean;
}

export function emailConfig(): EmailConfig {
  const from = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM;
  return {
    hasKey: Boolean(process.env.RESEND_API_KEY?.trim()),
    from,
    usesTestSender: from.toLowerCase().includes("@resend.dev"),
  };
}

/** Splits "a@x.com, b@y.com" into a clean list. Returns null if any entry is invalid. */
export function parseEmails(value: string | null | undefined): string[] | null {
  const list = (value ?? "")
    .split(/[,;\s]+/)
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return list.every((v) => EMAIL_RE.test(v)) ? Array.from(new Set(list)) : null;
}

/** Base URL for links inside emails: NEXT_PUBLIC_APP_URL, else the current request's host. */
export async function appBaseUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (env && !env.includes("localhost")) return env.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return env?.replace(/\/+$/, "") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function thaiResendError(status: number, message: string, from: string): string {
  const m = message.toLowerCase();
  if (status === 401 || m.includes("api key is invalid") || m.includes("missing api key"))
    return "RESEND_API_KEY ไม่ถูกต้อง กรุณาคัดลอก API key จาก resend.com ใหม่ แล้ว Redeploy";
  if (m.includes("only send testing emails") || m.includes("verify a domain"))
    return `ยังไม่ได้ยืนยันโดเมนใน Resend จึงส่งได้เฉพาะอีเมลที่ใช้สมัคร Resend เท่านั้น ให้ใส่อีเมลนั้นเป็นผู้รับ หรือยืนยันโดเมนก่อน (${message})`;
  if (m.includes("domain is not verified") || m.includes("not verified"))
    return `โดเมนของผู้ส่ง (${from}) ยังไม่ได้ยืนยันใน Resend กรุณายืนยันโดเมน หรือลบ RESEND_FROM_EMAIL ออกเพื่อใช้ onboarding@resend.dev`;
  if (status === 429) return "ส่งอีเมลถี่เกินไป กรุณารอสักครู่แล้วลองใหม่";
  if (status === 422 || status === 400) return `ข้อมูลอีเมลไม่ถูกต้อง: ${message}`;
  return `ส่งอีเมลไม่สำเร็จ (${status}): ${message}`;
}

export interface EmailAttachment {
  filename: string;
  /** base64 */
  content: string;
}

export async function sendEmail(input: { to: string[]; cc?: string[]; subject: string; html: string; text?: string; attachments?: EmailAttachment[] }): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, error: "ยังไม่ได้ตั้งค่า RESEND_API_KEY ใน Vercel (ดูวิธีในหน้า ตั้งค่า & ทดสอบอีเมล)" };
  if (!input.to.length) return { ok: false, error: "ยังไม่ได้ตั้งอีเมลผู้รับ (หน้า ตั้งค่า & ทดสอบอีเมล)" };
  const { from } = emailConfig();

  try {
    const res = await fetch(`${RESEND_API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: input.to,
        cc: input.cc?.length ? input.cc : undefined,
        subject: input.subject,
        html: input.html,
        text: input.text,
        attachments: input.attachments?.length ? input.attachments : undefined,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(input.attachments?.length ? 30000 : 15000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; error?: string };
    if (!res.ok) return { ok: false, error: thaiResendError(res.status, body.message ?? body.error ?? res.statusText, from) };
    return { ok: true, id: body.id ?? "" };
  } catch {
    return { ok: false, error: "เชื่อมต่อ Resend ไม่ได้ กรุณาลองใหม่อีกครั้ง" };
  }
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** Wraps content in a simple, email-client-safe branded layout (tables + inline styles). */
export function emailLayout(title: string, body: string): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Sarabun','Leelawadee UI','Tahoma',Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#047857;padding:20px 24px;color:#ffffff">
<div style="font-size:20px;font-weight:700">GCB Plantation</div>
<div style="font-size:12px;opacity:.85">หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล</div>
</td></tr>
<tr><td style="padding:24px">${body}</td></tr>
<tr><td style="padding:14px 24px;background:#f8fafc;color:#94a3b8;font-size:12px;text-align:center">อีเมลอัตโนมัติจากระบบ GCB Plantation · กรุณาอย่าตอบกลับอีเมลนี้</td></tr>
</table></td></tr></table></body></html>`;
}

export function emailButton(href: string, label: string, primary = true): string {
  const style = primary
    ? "background:#047857;color:#ffffff;border:1px solid #047857"
    : "background:#ffffff;color:#047857;border:1px solid #a7f3d0";
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:4px 6px 4px 0;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;${style}">${escapeHtml(label)}</a>`;
}
