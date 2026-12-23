import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduledTask } from "@/lib/crop-tasks";
import { emailButton, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { loadLineLink } from "@/lib/delivery-line";
import { lineConfig, pushLine, type LineMessage } from "@/lib/line";
import { RESULT_LABEL, type ReportResult } from "@/lib/task-reports";

const RESULT_COLOR: Record<ReportResult, string> = { done: "#15803d", partial: "#b45309", moved: "#b45309", skipped: "#64748b" };
const rai = (n: unknown) => (n === null || n === undefined ? "-" : Number(n).toLocaleString("th-TH", { maximumFractionDigits: 2 }));

function dmy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}/${m}/${y + 543}`;
}

/**
 * After a report is sent: email whoever assigned those tasks (step 32), and push a short summary
 * with the report link to the linked LINE group (step 13). Both are best-effort.
 */
export async function notifyTaskReport(
  admin: SupabaseClient,
  input: { date: string; reporterId: string; tasks: ScheduledTask[]; rows: Record<string, unknown>[]; reportUrl: string },
): Promise<{ summary: string; warnings: string[] }> {
  const warnings: string[] = [];
  const sent: string[] = [];
  const { data: me } = await admin.from("profiles").select("full_name").eq("id", input.reporterId).maybeSingle<{ full_name: string }>();
  const reporter = me?.full_name || "ผู้รายงาน";
  const plotName = new Map(input.tasks.map((t) => [t.subPlot.id, t.subPlot.name]));

  const lines = input.rows.map((r) => {
    const result = r.result as ReportResult;
    const isExtra = r.kind === "extra";
    return {
      task: String(r.task_name),
      plot: r.sub_plot_id ? plotName.get(String(r.sub_plot_id)) ?? "" : "",
      result: isExtra ? "นอกแผน" : RESULT_LABEL[result],
      color: isExtra ? "#7c3aed" : RESULT_COLOR[result],
      rai: isExtra ? "" : `${rai(r.actual_rai)} / ${rai(r.plan_rai)} ไร่`,
      moved: r.moved_to ? ` → ${dmy(String(r.moved_to))}` : "",
      photos: Array.isArray(r.photos) ? r.photos.length : 0,
    };
  });
  const taskName = String(input.rows.find((r) => r.kind === "plan")?.task_name ?? input.rows[0]?.task_name ?? "งาน");
  const pdfUrl = `${input.reportUrl}&print=1`;

  // --- email to the assigners --------------------------------------------------
  const assigners = [...new Set(input.tasks.map((t) => t.assignment?.assignedBy).filter((x): x is string => Boolean(x) && x !== input.reporterId))];
  if (assigners.length) {
    const rowsHtml = lines
      .map(
        (l) =>
          `<tr><td style="padding:7px 8px;border-top:1px solid #e2e8f0;font-size:14px">${escapeHtml(l.task)}${l.plot ? ` · <b>${escapeHtml(l.plot)}</b>` : ""}</td><td style="padding:7px 8px;border-top:1px solid #e2e8f0;font-size:14px;color:${l.color};font-weight:700;white-space:nowrap">${escapeHtml(l.result + l.moved)}</td><td style="padding:7px 8px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;white-space:nowrap">${escapeHtml(l.rai)}${l.photos ? ` · 📷 ${l.photos}` : ""}</td></tr>`,
      )
      .join("");
    const html = emailLayout(
      `รายงานผล ${taskName}`,
      `<p style="margin:0 0 6px;font-size:16px">คุณ${escapeHtml(reporter)} ส่งรายงานผลงานวันที่ ${dmy(input.date)}</p>
<p style="margin:0 0 14px;font-size:14px;color:#475569">เทียบกับแผนในปฏิทินงานแปลง ดูรูปและพื้นที่ที่วาดบนแผนที่ได้ในรายงานประจำวัน</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;margin:0 0 18px">
<tr style="background:#f8fafc"><th style="padding:7px 8px;text-align:left;font-size:13px;color:#475569">งาน / แปลง</th><th style="padding:7px 8px;text-align:left;font-size:13px;color:#475569">ผลเทียบแผน</th><th style="padding:7px 8px;text-align:left;font-size:13px;color:#475569">ทำจริง / แผน</th></tr>
${rowsHtml}</table>
<p style="margin:0">${emailButton(input.reportUrl, "เปิดรายงานประจำวัน")}${emailButton(pdfUrl, "ดาวน์โหลด PDF", false)}</p>`,
    );
    for (const id of assigners) {
      try {
        const { data } = await admin.auth.admin.getUserById(id);
        const to = data?.user?.email;
        if (!to) continue;
        const r = await sendEmail({ to: [to], subject: `รายงานผล: ${taskName} · ${reporter} · ${dmy(input.date)}`, html });
        if (r.ok) sent.push(to);
        else warnings.push(`ส่งอีเมลถึง ${to} ไม่สำเร็จ: ${r.error}`);
      } catch {
        warnings.push("อ่านอีเมลผู้มอบหมายไม่ได้");
      }
    }
  }

  // --- LINE group -------------------------------------------------------------
  let lineSent = false;
  if (lineConfig().hasToken) {
    const link = await loadLineLink().catch(() => null);
    if (link?.groupId && link.notifyReports) {
      const body: LineMessage[] = lines.slice(0, 10).map((l) => ({
        type: "box",
        layout: "vertical",
        margin: "md",
        contents: [
          { type: "text", text: `${l.task}${l.plot ? ` · ${l.plot}` : ""}`, size: "sm", weight: "bold", wrap: true, color: "#0f172a" },
          { type: "text", text: `${l.result}${l.moved}${l.rai ? ` · ${l.rai}` : ""}${l.photos ? ` · 📷 ${l.photos}` : ""}`, size: "xs", wrap: true, color: l.color },
        ],
      }));
      if (lines.length > 10) body.push({ type: "text", text: `และอีก ${lines.length - 10} รายการ`, size: "xs", color: "#64748b", margin: "md" });
      const msg: LineMessage = {
        type: "flex",
        altText: `รายงานผล ${taskName} · ${reporter} · ${dmy(input.date)}`,
        contents: {
          type: "bubble",
          size: "mega",
          header: {
            type: "box",
            layout: "vertical",
            backgroundColor: "#1f5a2e",
            paddingAll: "14px",
            contents: [
              { type: "text", text: "GCB Plantation · รายงานผลเทียบแผน", color: "#d1fae5", size: "sm" },
              { type: "text", text: `${reporter} · ${dmy(input.date)}`, color: "#ffffff", size: "md", weight: "bold", wrap: true },
            ],
          },
          body: { type: "box", layout: "vertical", spacing: "sm", contents: body },
          footer: {
            type: "box",
            layout: "vertical",
            spacing: "sm",
            contents: [
              { type: "button", style: "primary", color: "#1f5a2e", height: "sm", action: { type: "uri", label: "เปิดรายงานประจำวัน", uri: input.reportUrl } },
              { type: "button", style: "secondary", height: "sm", action: { type: "uri", label: "ดาวน์โหลด PDF", uri: pdfUrl } },
            ],
          },
        },
      };
      const r = await pushLine(link.groupId, [msg]);
      if (r.ok) lineSent = true;
      else warnings.push(`ส่ง LINE ไม่สำเร็จ: ${r.error}`);
    }
  }

  const summary = [sent.length ? `ส่งอีเมลแจ้ง ${sent.join(", ")}` : "", lineSent ? "ส่งสรุปเข้ากลุ่ม LINE แล้ว" : ""].filter(Boolean).join(" · ");
  return { summary, warnings };
}
