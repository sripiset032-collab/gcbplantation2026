import { emailButton, emailLayout, escapeHtml } from "@/lib/email";
import { thaiDate, weekLabel, type WeekGroup } from "@/lib/week-plan";

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

export function weekEmailSubject(weekStart: string, count: number): string {
  return `แผนงานสัปดาห์ ${weekLabel(weekStart)} · ${count} งาน`;
}

export function weekEmailHtml(i: { name: string; senderName: string; weekStart: string; groups: WeekGroup[]; note: string; url: string }): string {
  const rows = i.groups
    .map(
      (g) => `<tr>
<td style="padding:7px 10px;border-top:1px solid #e2e8f0;font-size:14px"><b>${escapeHtml(g.taskName)}</b>${g.planLabel ? `<div style="font-size:12px;color:#64748b">${escapeHtml(g.planLabel)}</div>` : ""}${g.overdue ? `<div style="font-size:12px;color:#dc2626;font-weight:700">เลยกำหนด</div>` : ""}</td>
<td style="padding:7px 10px;border-top:1px solid #e2e8f0;font-size:13px;color:#334155">${escapeHtml(g.plots.join(", "))}<div style="color:#64748b">${rai(g.area)} ไร่</div></td>
<td style="padding:7px 10px;border-top:1px solid #e2e8f0;font-size:13px;white-space:nowrap">${g.windowStart === g.windowEnd ? thaiDate(g.dueDate) : `${thaiDate(g.windowStart)} – ${thaiDate(g.windowEnd)}`}</td>
</tr>`,
    )
    .join("");
  const body = `
<p style="margin:0 0 6px;font-size:16px">เรียน คุณ${escapeHtml(i.name)}</p>
<p style="margin:0 0 14px;font-size:14px;color:#475569">แผนงานของคุณสัปดาห์ <b>${weekLabel(i.weekStart)}</b> จากคุณ${escapeHtml(i.senderName)} มี ${i.groups.length} งาน</p>
${i.note.trim() ? `<div style="margin:0 0 14px;padding:10px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:14px;color:#14532d">${escapeHtml(i.note.trim()).replace(/\n/g, "<br>")}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;margin:0 0 18px">
<tr style="background:#f8fafc"><th style="padding:8px 10px;text-align:left;font-size:13px;color:#475569">งาน</th><th style="padding:8px 10px;text-align:left;font-size:13px;color:#475569">แปลง</th><th style="padding:8px 10px;text-align:left;font-size:13px;color:#475569">ช่วงที่ทำ</th></tr>
${rows}
</table>
<p style="margin:0 0 8px">${emailButton(i.url, "เปิดแผนสัปดาห์ / ตอบกลับ")}</p>
<p style="margin:8px 0 0;font-size:13px;color:#64748b">ทำแต่ละงานเสร็จแล้วกด “รายงานผล” · ท้ายสัปดาห์ตอบกลับว่าเป็นไปตามแผนไหม และเพิ่มเติมสิ่งที่เกิดขึ้น/งานนอกแผนได้ในหน้าเดียวกัน</p>`;
  return emailLayout(weekEmailSubject(i.weekStart, i.groups.length), body);
}
