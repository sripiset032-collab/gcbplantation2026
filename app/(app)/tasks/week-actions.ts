"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayInBangkok } from "@/lib/format";
import { thaiDbError, type ActionResult } from "@/lib/errors";
import { appBaseUrl, emailButton, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { mondayOf, REPLY_LABEL, weekLabel, type ReplyStatus } from "@/lib/week-plan";
import { emailWeekPlan } from "@/lib/week-plan-send";
import { isPM, PM_ONLY_ERROR } from "@/lib/roles";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 36 (step36-planted-week-plan.sql) ใน Supabase";
const missing = (code?: string) => code === "42P01" || code === "PGRST205";

/** Owner/Admin: email each assignee their tasks of the week (one email per person). */
export async function sendWeekPlan(input: {
  week_start: string;
  note: string;
  plant_id: string | null;
}): Promise<ActionResult & { sent?: number; failed?: string[]; unassigned?: number }> {
  const { profile, userId } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };
  if (!DATE_RE.test(input.week_start)) return { ok: false, error: "สัปดาห์ไม่ถูกต้อง" };
  const week = mondayOf(input.week_start);
  const supabase = await createClient();
  const probe = await supabase.from("crop_week_plans").select("id").limit(1);
  if (probe.error) return { ok: false, error: missing(probe.error.code) ? NOT_READY : thaiDbError(probe.error) };

  const note = input.note.trim().slice(0, 1000);
  const { recipients, unassigned } = await emailWeekPlan(supabase, createAdminClient(), {
    weekStart: week,
    today: todayInBangkok(),
    plantId: input.plant_id,
    note,
    senderName: profile.full_name || "ผู้ดูแลระบบ",
    baseUrl: await appBaseUrl(),
  });
  if (!recipients.length)
    return { ok: false, error: unassigned ? `ยังไม่มีงานที่มอบหมายในสัปดาห์นี้ (ยังไม่มอบหมาย ${unassigned} งาน) · มอบหมายในปฏิทินงานก่อน` : "ไม่มีงานค้างในสัปดาห์นี้" };
  const { error } = await supabase.from("crop_week_plans").insert({ week_start: week, plant_id: input.plant_id, note, recipients, sent_by: userId });
  if (error) return { ok: false, error: thaiDbError(error) };
  revalidatePath("/tasks/week");
  return { ok: true, sent: recipients.filter((r) => r.ok).length, failed: recipients.filter((r) => !r.ok).map((r) => `${r.name} (${r.error})`), unassigned };
}

/** Anyone: reply to the week's plan (ตามแผนไหม + เพิ่มเติม). Emails whoever sent the plan. */
export async function replyWeekPlan(input: { week_start: string; status: ReplyStatus; note: string }): Promise<ActionResult> {
  const { profile, userId } = await requireSession();
  if (!DATE_RE.test(input.week_start)) return { ok: false, error: "สัปดาห์ไม่ถูกต้อง" };
  if (!(input.status in REPLY_LABEL)) return { ok: false, error: "กรุณาเลือกผล" };
  const note = input.note.trim().slice(0, 2000);
  if (input.status !== "on_plan" && !note) return { ok: false, error: "กรุณาเขียนเพิ่มเติมว่าไม่ตามแผนตรงไหน เพราะอะไร" };
  const week = mondayOf(input.week_start);
  const supabase = await createClient();
  const { error } = await supabase.from("crop_week_replies").insert({ week_start: week, user_id: userId, status: input.status, note });
  if (error) return { ok: false, error: missing(error.code) ? NOT_READY : thaiDbError(error) };

  // Tell the people who sent this week's plan (quietly skipped if email is not set up)
  try {
    const { data: plans } = await supabase.from("crop_week_plans").select("sent_by").eq("week_start", week);
    const senders = [...new Set(((plans ?? []) as { sent_by: string | null }[]).map((p) => p.sent_by).filter((x): x is string => Boolean(x) && x !== userId))];
    if (senders.length) {
      const admin = createAdminClient();
      const emails: string[] = [];
      for (const id of senders) {
        const { data } = await admin.auth.admin.getUserById(id);
        if (data?.user?.email) emails.push(data.user.email);
      }
      if (emails.length) {
        const base = await appBaseUrl();
        const subject = `ตอบกลับแผนสัปดาห์ ${weekLabel(week)} · ${profile.full_name || "ผู้ใช้"} · ${REPLY_LABEL[input.status]}`;
        const color = input.status === "on_plan" ? "#16a34a" : input.status === "partly" ? "#d97706" : "#dc2626";
        await sendEmail({
          to: emails,
          subject,
          html: emailLayout(
            subject,
            `<p style="margin:0 0 10px;font-size:15px">คุณ${escapeHtml(profile.full_name || "ผู้ใช้")} ตอบกลับแผนสัปดาห์ <b>${weekLabel(week)}</b></p>
<p style="margin:0 0 12px"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${color};color:#fff;font-weight:700;font-size:14px">${REPLY_LABEL[input.status]}</span></p>
${note ? `<div style="margin:0 0 16px;padding:10px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:14px">${escapeHtml(note).replace(/\n/g, "<br>")}</div>` : ""}
<p>${emailButton(`${base}/tasks/week?start=${week}`, "เปิดแผนสัปดาห์")}</p>`,
          ),
          text: `${subject}\n${note}\n${base}/tasks/week?start=${week}`,
        });
      }
    }
  } catch {
    // the reply is saved; the email is a bonus
  }
  revalidatePath("/tasks/week");
  return { ok: true };
}

export async function deleteWeekReply(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("crop_week_replies").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: "ลบไม่ได้ (ลบได้เฉพาะของตัวเอง)" };
  revalidatePath("/tasks/week");
  return { ok: true };
}
