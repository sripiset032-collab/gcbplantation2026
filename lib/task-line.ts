import { addDays, loadCropTasks, type ScheduledTask } from "@/lib/crop-tasks";
import { loadLineLink } from "@/lib/delivery-line";
import { lineConfig, pushLine, type LineMessage, type LineResult } from "@/lib/line";
import { parseDayPlan } from "@/lib/day-plan";
import { dayLineRows, dayPlanLineMessage, loadPlaceNames } from "@/lib/day-plan-line";
import { dayTasks } from "@/lib/day-plan-tasks";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayInBangkok } from "@/lib/format";

const MAX_ROWS = 12;

function thaiShortDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y + 543}`;
}

interface DigestRow {
  label: string;
  detail: string;
  late: boolean;
}

/** Groups due/overdue tasks into "task · source — N แปลง" rows. */
export function digestRows(tasks: ScheduledTask[]): DigestRow[] {
  const map = new Map<string, { t: ScheduledTask; plots: string[]; late: boolean }>();
  for (const t of tasks) {
    if (t.status !== "due" && t.status !== "overdue") continue;
    const k = `${t.template.code}|${t.dueDate}|${t.subPlot.source}|${t.status}`;
    const g = map.get(k);
    if (g) g.plots.push(t.subPlot.name);
    else map.set(k, { t, plots: [t.subPlot.name], late: t.status === "overdue" });
  }
  return [...map.values()]
    .sort((a, b) => Number(b.late) - Number(a.late) || a.t.dueDate.localeCompare(b.t.dueDate))
    .map(({ t, plots, late }) => ({
      label: `${t.template.name} · ${t.subPlot.source}`,
      detail: `${plots.length} แปลง (${plots.slice(0, 4).join(", ")}${plots.length > 4 ? " …" : ""}) · ${
        late ? `เลยกำหนด ทำได้ถึง ${thaiShortDate(t.windowEnd)}` : `ทำได้ถึง ${thaiShortDate(t.windowEnd)}`
      }`,
      late,
    }));
}

export function taskDigestMessage(rows: DigestRow[], counts: { overdue: number; due: number; week: number }, today: string, url: string | null): LineMessage {
  const shown = rows.slice(0, MAX_ROWS);
  const body: LineMessage[] = [
    {
      type: "text",
      wrap: true,
      size: "sm",
      color: "#334155",
      text: `เลยกำหนด ${counts.overdue} · ทำได้วันนี้ ${counts.due} · ใน 7 วันข้างหน้า ${counts.week} งาน`,
    },
    { type: "separator", margin: "md" },
  ];
  if (!shown.length) body.push({ type: "text", text: "ไม่มีงานค้างวันนี้ 🎉", size: "md", margin: "md", color: "#065f46" });
  for (const r of shown) {
    body.push({
      type: "box",
      layout: "vertical",
      margin: "md",
      contents: [
        { type: "text", text: `${r.late ? "🔴" : "🟡"} ${r.label}`, weight: "bold", size: "sm", wrap: true, color: r.late ? "#b91c1c" : "#065f46" },
        { type: "text", text: r.detail, size: "xs", wrap: true, color: "#64748b" },
      ],
    });
  }
  if (rows.length > shown.length)
    body.push({ type: "text", text: `และอีก ${rows.length - shown.length} รายการ ดูในแอป`, size: "xs", margin: "md", color: "#64748b" });

  return {
    type: "flex",
    altText: `งานแปลงวันนี้ ${thaiShortDate(today)} · เลยกำหนด ${counts.overdue} · ทำได้วันนี้ ${counts.due}`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#1f5a2e",
        paddingAll: "16px",
        contents: [
          { type: "text", text: "GCB Plantation · งานแปลงวันนี้", color: "#d1fae5", size: "sm" },
          { type: "text", text: thaiShortDate(today), color: "#ffffff", size: "lg", weight: "bold" },
        ],
      },
      body: { type: "box", layout: "vertical", spacing: "sm", contents: body },
      ...(url
        ? {
            footer: {
              type: "box",
              layout: "vertical",
              contents: [
                { type: "button", style: "primary", color: "#1f5a2e", height: "sm", action: { type: "uri", label: "เปิดปฏิทินงาน", uri: url } },
              ],
            },
          }
        : {}),
    },
  };
}

export type DigestResult = LineResult | { ok: true; skipped: string };

/**
 * Sends today's plan (แผนรายวัน + assigned calendar tasks) to the linked LINE group.
 * Without a plan for today it falls back to the summary of due/overdue calendar tasks.
 * `force` (manual button) sends even when reminders are off, already sent today, or nothing is due.
 */
export async function sendTaskDigest(baseUrl: string, opts: { force?: boolean } = {}): Promise<DigestResult> {
  if (!lineConfig().hasToken) return { ok: false, error: "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน Vercel" };
  const link = await loadLineLink();
  if (!link.ready) return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 13 (LINE)" };
  if (!link.groupId) return { ok: false, error: "ยังไม่ได้เชื่อมกลุ่ม LINE" };

  const admin = createAdminClient();
  const { data: s } = await admin.from("line_settings").select("*").eq("id", 1).maybeSingle();
  const today = todayInBangkok();
  if (!opts.force) {
    if (!s?.task_reminders) return { ok: true, skipped: "ปิดสรุปงานประจำวันอยู่" };
    if (s.task_reminded_on && String(s.task_reminded_on).slice(0, 10) === today) return { ok: true, skipped: "ส่งของวันนี้ไปแล้ว" };
  }

  const data = await loadCropTasks(admin, { today });
  if (!data.ready) return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 17 (ปฏิทินงาน)" };
  const markSent = async () => {
    if (!opts.force && "task_reminded_on" in (s ?? {})) await admin.from("line_settings").update({ task_reminded_on: today }).eq("id", 1);
  };

  const { data: planRow } = await admin.from("crop_day_plans").select("*").eq("plan_date", today).maybeSingle();
  const plan = parseDayPlan(planRow as Record<string, unknown> | null);
  const { rows, unassigned } = dayLineRows(plan, dayTasks(data.tasks, today, today), await loadPlaceNames(admin, data.subPlots));
  if (rows.length) {
    const sent = await pushLine(link.groupId, [dayPlanLineMessage({ date: today, today, rows, unassigned, note: plan?.note ?? "", baseUrl })]);
    if (sent.ok) await markSent();
    return sent;
  }

  const weekEnd = addDays(today, 7);
  const counts = { overdue: 0, due: 0, week: 0 };
  for (const t of data.tasks) {
    if (t.status === "overdue") counts.overdue++;
    else if (t.status === "due") counts.due++;
    else if (t.status === "upcoming" && t.windowStart <= weekEnd) counts.week++;
  }
  if (!opts.force && counts.overdue + counts.due === 0) return { ok: true, skipped: "วันนี้ไม่มีงานค้าง" };

  const url = baseUrl.startsWith("https://") ? `${baseUrl}/tasks` : null;
  const result = await pushLine(link.groupId, [taskDigestMessage(digestRows(data.tasks), counts, today, url)]);
  if (result.ok) await markSent();
  return result;
}
