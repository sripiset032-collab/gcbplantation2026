import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { appBaseUrl, emailButton, emailLayout, escapeHtml, parseEmails, sendEmail } from "@/lib/email";
import { EXEC_REPORT_RE, renderPage } from "@/lib/report-render";
import { canSeeAll } from "@/lib/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Step 47c — POST { to, kind: pdf|png|both, path, note } → emails the Daily Executive
 * Report as attachments (Resend) to the typed addresses, sender's address in reply-to text.
 */
export async function POST(request: NextRequest) {
  const session = await requireSession();
  if (!canSeeAll(session.profile.role)) return Response.json({ ok: false, error: "ไม่มีสิทธิ์ส่งรายงานนี้" }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { to?: string; kind?: string; path?: string; note?: string; date?: string };
  const to = parseEmails(body.to ?? "");
  if (!to || to.length === 0) return Response.json({ ok: false, error: "กรอกอีเมลผู้รับให้ถูกต้อง (คั่นหลายคนด้วย , )" }, { status: 400 });
  if (to.length > 20) return Response.json({ ok: false, error: "ส่งได้ครั้งละไม่เกิน 20 อีเมล" }, { status: 400 });
  const path = body.path ?? "";
  if (!EXEC_REPORT_RE.test(path)) return Response.json({ ok: false, error: "bad path" }, { status: 400 });
  const kind = body.kind === "png" || body.kind === "both" ? body.kind : "pdf";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date ?? "") ? body.date! : new Date().toISOString().slice(0, 10);
  const base = `GCB_Plantation_Daily_Report_${date}`;
  const note = (body.note ?? "").slice(0, 1000);

  try {
    const r = await renderPage(request, path, { pdf: kind !== "png", png: kind !== "pdf" });
    const attachments = [
      ...(r.pdf ? [{ filename: `${base}.pdf`, content: r.pdf.toString("base64") }] : []),
      ...(r.png ? [{ filename: `${base}.png`, content: r.png.toString("base64") }] : []),
    ];
    const link = `${await appBaseUrl()}${path}`;
    const sender = session.profile.full_name || session.email;
    const html = emailLayout(
      "รายงานผลการดำเนินงานประจำวัน",
      `<p style="margin:0 0 8px;font-size:18px;font-weight:700;color:#0c7a55">รายงานผลการดำเนินงานโครงการ Plantation</p>
<p style="margin:0 0 12px;color:#475569">Daily Executive Report · ${escapeHtml(date)} · ส่งโดย ${escapeHtml(sender)}</p>
${note ? `<p style="margin:0 0 12px;padding:12px;border-radius:10px;background:#ecfdf5;white-space:pre-wrap">${escapeHtml(note)}</p>` : ""}
<p style="margin:0 0 12px">ไฟล์รายงานแนบมากับอีเมลนี้ (${attachments.map((a) => escapeHtml(a.filename)).join(", ")})</p>
${emailButton(link, "เปิดรายงานในระบบ (ต้องเข้าสู่ระบบ)", false)}`,
    );
    const res = await sendEmail({ to, subject: `รายงานผลการดำเนินงาน GCB Plantation ${date}`, html, attachments });
    if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: 502 });
    return Response.json({ ok: true, sent: to.length });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[api/reports/email]", msg);
    return Response.json({ ok: false, error: `สร้างไฟล์ไม่สำเร็จ: ${msg.slice(0, 200)}` }, { status: 500 });
  }
}
