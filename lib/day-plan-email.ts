import { emailButton, emailLayout, escapeHtml } from "@/lib/email";
import { dayLabel, type DayEmailLine } from "@/lib/day-plan";

export function dayEmailSubject(date: string, count: number): string {
  return `แผนงาน${dayLabel(date)} · ${count} งาน`;
}

export function dayEmailHtml(i: { name: string; senderName: string; date: string; lines: DayEmailLine[]; note: string; url: string }): string {
  const rows = i.lines
    .map(
      (l, n) => `<tr><td style="padding:9px 10px;border-top:1px solid #e2e8f0;font-size:14px;vertical-align:top;width:24px;color:#64748b">${n + 1}.</td>
<td style="padding:9px 10px;border-top:1px solid #e2e8f0;font-size:14px"><b>${escapeHtml(l.name)}</b><div style="color:#334155">${escapeHtml(l.where)}</div>${l.detail ? `<div style="font-size:12px;color:#64748b">${escapeHtml(l.detail)}</div>` : ""}</td></tr>`,
    )
    .join("");
  const body = `
<p style="margin:0 0 6px;font-size:16px">คุณ${escapeHtml(i.name)}</p>
<p style="margin:0 0 14px;font-size:14px;color:#475569">แผนงานของคุณ <b>${dayLabel(i.date)}</b> จากคุณ${escapeHtml(i.senderName)} มี ${i.lines.length} งาน</p>
${i.note.trim() ? `<div style="margin:0 0 14px;padding:10px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:14px;color:#14532d">${escapeHtml(i.note.trim()).replace(/\n/g, "<br>")}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;margin:0 0 18px">${rows}</table>
<p style="margin:0 0 8px;text-align:center">${emailButton(i.url, "เปิดงานวันนี้ / รายงานผล")}</p>
<p style="margin:8px 0 0;font-size:13px;color:#64748b;text-align:center">ทำเสร็จกด ✅ · ทำไม่ได้ตามแผนกด ✖ แล้วใส่เหตุผล · งานที่เพิ่มเองให้รายงานที่ “+ งานนอกแผน”</p>`;
  return emailLayout(dayEmailSubject(i.date, i.lines.length), body);
}

