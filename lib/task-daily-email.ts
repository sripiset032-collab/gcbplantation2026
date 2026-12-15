import type { SupabaseClient } from "@supabase/supabase-js";
import { planTypeOf, workArea, type ScheduledTask } from "@/lib/crop-tasks";
import { emailButton, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { thaiDate } from "@/lib/week-plan";

/**
 * Step 40: every morning each person gets "งานวันนี้" — the tasks assigned to them that can be done today
 * or are late — with one button to report the results (/tasks/today).
 * Owners also get the whole farm's list (incl. tasks not assigned to anyone).
 */

const ICON: Record<string, string> = { water: "💧", stump: "🪵", cut: "✂️", fertilizer: "🌱", replant: "🌿", planting: "🌾", other: "📋" };
const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
export const pause = () => new Promise((r) => setTimeout(r, 600));
const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

export interface DailyLine {
  icon: string;
  name: string;
  where: string;
  area: number;
  until: string;
  late: boolean;
  who: string;
}

/** Due/overdue tasks in lines of "task · source · plots". */
export function dailyLines(tasks: ScheduledTask[], withWho = false): DailyLine[] {
  const m = new Map<string, ScheduledTask[]>();
  for (const t of tasks) {
    if (t.status !== "due" && t.status !== "overdue") continue;
    const k = `${t.template.code}|${t.subPlot.source}|${t.status}|${withWho ? t.assignment?.assigneeId ?? "" : ""}`;
    m.set(k, [...(m.get(k) ?? []), t]);
  }
  return [...m.values()]
    .map((list) => {
      const t = list[0];
      const remain = (x: ScheduledTask) =>
        x.template.kind === "cut" && x.subPlot.cutProgress ? Math.max(0, workArea(x.subPlot) - x.subPlot.cutProgress.rai) : workArea(x.subPlot);
      return {
        icon: ICON[planTypeOf(t.template.kind)] ?? "📋",
        name: t.template.name,
        where: `${t.subPlot.source} · ${list.map((x) => x.subPlot.name).join(", ")}`,
        area: list.reduce((s, x) => s + remain(x), 0),
        until: list.map((x) => x.windowEnd).sort()[0],
        late: t.status === "overdue",
        who: withWho ? t.assignment?.assigneeName ?? "ยังไม่มอบหมาย" : "",
      };
    })
    .sort((a, b) => Number(b.late) - Number(a.late) || a.until.localeCompare(b.until));
}

function dayLabel(iso: string): string {
  return `${DOW[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${thaiDate(iso)}`;
}

export function dailyEmailSubject(today: string, lines: DailyLine[]): string {
  const late = lines.filter((l) => l.late).length;
  return `งานวันนี้ ${dayLabel(today)} · ${lines.length} งาน${late ? ` (เลยกำหนด ${late})` : ""}`;
}

export function dailyEmailHtml(i: { name: string; today: string; lines: DailyLine[]; url: string; everyone?: boolean }): string {
  const block = (l: DailyLine) => `<tr><td style="padding:10px 12px;border:1px solid ${l.late ? "#fecaca" : "#e2e8f0"};border-radius:10px;font-size:14px;background:#fff">
${l.icon} <b>${escapeHtml(l.name)}</b> · ${escapeHtml(l.where)} · ${rai(l.area)} ไร่
<div style="font-size:12px;color:${l.late ? "#dc2626" : "#64748b"}">${l.late ? `เลยกำหนด (ควรเสร็จ ${thaiDate(l.until)})` : `ทำได้ถึง ${thaiDate(l.until)}`}${l.who ? ` · ${escapeHtml(l.who)}` : ""}</div>
</td></tr><tr><td style="height:6px"></td></tr>`;
  const late = i.lines.filter((l) => l.late);
  const due = i.lines.filter((l) => !l.late);
  const section = (title: string, color: string, list: DailyLine[]) =>
    list.length
      ? `<p style="margin:14px 0 6px;font-size:15px;font-weight:700;color:${color}">${title} ${list.length} งาน</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate">${list.map(block).join("")}</table>`
      : "";
  const body = `
<p style="margin:0 0 4px;font-size:16px">คุณ${escapeHtml(i.name)} · <b>งาน${i.everyone ? "ทั้งหมด" : ""}วันนี้ ${dayLabel(i.today)}</b></p>
${section("🔴 เลยกำหนด", "#dc2626", late)}
${section("🟡 ทำได้วันนี้", "#854d0e", due)}
<p style="margin:18px 0 6px;text-align:center">${emailButton(i.url, "กดรายงานผลงานวันนี้")}</p>
<p style="margin:6px 0 0;font-size:13px;color:#64748b;text-align:center">ทำไม่ได้ตามแผน หรือมีงานนอกแผน กดปุ่มเดียวกันแล้วเลือก “ไม่ได้ทำ” หรือ “+ งานนอกแผน”</p>`;
  return emailLayout(dailyEmailSubject(i.today, i.lines), body);
}

/** Sends today's emails. `db` must see every plot (service key). */
export async function sendDailyTaskEmails(
  admin: SupabaseClient,
  tasks: ScheduledTask[],
  opts: { today: string; baseUrl: string },
): Promise<{ sent: number; failed: string[]; skipped: number }> {
  const url = `${opts.baseUrl}/tasks/today`;
  const byPerson = new Map<string, { name: string; tasks: ScheduledTask[] }>();
  for (const t of tasks) {
    if (!t.assignment || (t.status !== "due" && t.status !== "overdue")) continue;
    const g = byPerson.get(t.assignment.assigneeId) ?? { name: t.assignment.assigneeName, tasks: [] };
    g.tasks.push(t);
    byPerson.set(t.assignment.assigneeId, g);
  }
  // Owners: whole-farm list (replaces their personal list)
  const { data: owners } = await admin.from("profiles").select("id, full_name").eq("role", "owner");
  const ownerIds = new Set(((owners ?? []) as { id: string }[]).map((o) => o.id));
  const allLines = dailyLines(tasks, true);

  const jobs: { id: string; name: string; lines: DailyLine[]; everyone: boolean }[] = [];
  for (const o of (owners ?? []) as { id: string; full_name: string }[])
    if (allLines.length) jobs.push({ id: o.id, name: o.full_name || "ผู้บริหาร", lines: allLines, everyone: true });
  for (const [id, p] of byPerson) if (!ownerIds.has(id)) jobs.push({ id, name: p.name, lines: dailyLines(p.tasks), everyone: false });

  let sent = 0;
  let skipped = 0;
  const failed: string[] = [];
  for (const j of jobs) {
    if (!j.lines.length) {
      skipped++;
      continue;
    }
    let email = "";
    try {
      const { data: u } = await admin.auth.admin.getUserById(j.id);
      email = u?.user?.email ?? "";
    } catch {
      email = "";
    }
    if (!email) {
      failed.push(`${j.name} (ไม่มีอีเมล)`);
      continue;
    }
    if (sent + failed.length) await pause(); // Resend allows ~2 emails per second
    const res = await sendEmail({
      to: [email],
      subject: dailyEmailSubject(opts.today, j.lines),
      html: dailyEmailHtml({ name: j.name, today: opts.today, lines: j.lines, url, everyone: j.everyone }),
      text: `งานวันนี้ ${dayLabel(opts.today)}\n${j.lines.map((l) => `${l.late ? "[เลยกำหนด] " : ""}${l.name} · ${l.where} · ${rai(l.area)} ไร่`).join("\n")}\nรายงานผล: ${url}`,
    });
    if (res.ok) sent++;
    else failed.push(`${j.name} (${res.error.slice(0, 120)})`);
  }
  return { sent, failed, skipped };
}
