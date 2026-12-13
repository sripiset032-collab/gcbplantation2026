import { emailButton, emailLayout, escapeHtml, sendEmail, type EmailResult } from "@/lib/email";

function thaiDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

export interface AssignEmailInput {
  to: string;
  assigneeName: string;
  assignerName: string;
  taskName: string;
  /** e.g. "แผนการให้น้ำ" (step 34) */
  planLabel?: string;
  /** e.g. "วันที่ 5 หลังปลูก" */
  dayLabel: string;
  dueDate: string;
  windowStart: string;
  windowEnd: string;
  plots: { name: string; source: string; areaRai: number }[];
  note: string;
  url: string;
}

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

export function assignEmailSubject(i: Pick<AssignEmailInput, "taskName" | "plots" | "windowEnd" | "planLabel">): string {
  return `มอบหมาย${i.planLabel ?? "งาน"}: ${i.taskName} · ${i.plots.length} แปลง · ทำให้เสร็จภายใน ${thaiDate(i.windowEnd)}`;
}

/** HTML body of the "you were assigned a task" email (also used for the preview image). */
export function assignEmailHtml(i: AssignEmailInput): string {
  const area = i.plots.reduce((s, p) => s + p.areaRai, 0);
  const windowText = i.windowStart === i.windowEnd ? thaiDate(i.dueDate) : `${thaiDate(i.windowStart)} – ${thaiDate(i.windowEnd)}`;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:7px 0;color:#64748b;font-size:14px;width:34%;vertical-align:top">${escapeHtml(label)}</td><td style="padding:7px 0;font-size:14px;color:#0f172a;vertical-align:top">${value}</td></tr>`;
  const plotRows = i.plots
    .map(
      (p) =>
        `<tr><td style="padding:6px 10px;border-top:1px solid #e2e8f0;font-size:14px">${escapeHtml(p.name)}</td><td style="padding:6px 10px;border-top:1px solid #e2e8f0;font-size:14px;color:#64748b">${escapeHtml(p.source)}</td><td style="padding:6px 10px;border-top:1px solid #e2e8f0;font-size:14px;text-align:right">${rai(p.areaRai)}</td></tr>`,
    )
    .join("");

  const body = `
<p style="margin:0 0 6px;font-size:16px">เรียน คุณ${escapeHtml(i.assigneeName)}</p>
<p style="margin:0 0 16px;font-size:14px;color:#475569">คุณ${escapeHtml(i.assignerName)} มอบหมายงานในปฏิทินงานแปลงให้คุณ รายละเอียดดังนี้</p>
<div style="margin:0 0 18px;padding:14px 18px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0">
${i.planLabel ? `<div style="font-size:12px;color:#047857;font-weight:700">${escapeHtml(i.planLabel)}</div>` : ""}<div style="font-size:20px;font-weight:700;color:#065f46">${escapeHtml(i.taskName)}</div>
<div style="font-size:13px;color:#047857;margin-top:2px">${escapeHtml(i.dayLabel)} · ${i.plots.length} แปลง · ${rai(area)} ไร่</div>
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px">
${row("ครบกำหนด", `<b>${thaiDate(i.dueDate)}</b>`)}
${row("ช่วงที่ทำได้", windowText)}
${i.note.trim() ? row("หมายเหตุจากผู้มอบหมาย", escapeHtml(i.note.trim()).replace(/\n/g, "<br>")) : ""}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;margin:0 0 20px">
<tr style="background:#f8fafc"><th style="padding:8px 10px;text-align:left;font-size:13px;color:#475569">แปลงย่อย</th><th style="padding:8px 10px;text-align:left;font-size:13px;color:#475569">Source</th><th style="padding:8px 10px;text-align:right;font-size:13px;color:#475569">ไร่</th></tr>
${plotRows}
</table>
<p style="margin:0 0 8px">${emailButton(i.url, "เปิดงานของฉัน / รายงานผล")}</p>
<p style="margin:8px 0 0;font-size:13px;color:#64748b">ทำเสร็จแล้วกด “รายงานผล” ที่งานนี้ในแอป ใส่ผลเทียบแผน วาดพื้นที่บนแผนที่ และแนบรูป ระบบจะส่งรายงานให้ผู้มอบหมายทางอีเมลทันที</p>`;
  return emailLayout(assignEmailSubject(i), body);
}

export async function sendAssignEmail(i: AssignEmailInput): Promise<EmailResult> {
  const text = [
    `เรียน คุณ${i.assigneeName}`,
    `คุณ${i.assignerName} มอบหมายงาน "${i.taskName}" ให้คุณ (${i.plots.length} แปลง: ${i.plots.map((p) => p.name).join(", ")})`,
    `ครบกำหนด ${thaiDate(i.dueDate)} · ทำได้ถึง ${thaiDate(i.windowEnd)}`,
    i.note.trim() ? `หมายเหตุ: ${i.note.trim()}` : "",
    `เปิดดู: ${i.url}`,
  ]
    .filter(Boolean)
    .join("\n");
  return sendEmail({ to: [i.to], subject: assignEmailSubject(i), html: assignEmailHtml(i), text });
}
