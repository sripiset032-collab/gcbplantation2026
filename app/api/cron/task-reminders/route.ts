import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { appBaseUrl } from "@/lib/email";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { sendTaskDigest } from "@/lib/task-line";
import { loadCropTasks } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { sendDailyTaskEmails } from "@/lib/task-daily-email";
import { emailWeekPlan } from "@/lib/week-plan-send";
import { mondayOf } from "@/lib/week-plan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron (vercel.json) calls this every morning 07:00 Bangkok with `Authorization: Bearer <CRON_SECRET>`.
 * Step 61: today's plan to the LINE group first (only when the LINE bot is set up)
 * Step 40: 1) email "งานวันนี้" to each assignee (+ whole list to owners)
 *          2) Mondays: email the week plan, unless someone already sent it this week
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const got = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (serviceKeyStatus() !== "ok") return NextResponse.json({ ok: false, error: "no service key" }, { status: 500 });

  const base = await appBaseUrl();
  const admin = createAdminClient();
  const today = todayInBangkok();
  const out: Record<string, unknown> = { today };

  // LINE first: one quick request, so slow emails below cannot use up the time limit before it
  out.line = await sendTaskDigest(base).catch((e) => ({ ok: false, error: String(e) }));

  try {
    const data = await loadCropTasks(admin, { today });
    out.daily = data.ready ? await sendDailyTaskEmails(admin, data.tasks, { today, baseUrl: base }) : "calendar SQL not run";
  } catch (e) {
    out.daily = { error: e instanceof Error ? e.message : String(e) };
  }

  if (mondayOf(today) === today) {
    try {
      const { data: already, error } = await admin.from("crop_week_plans").select("id").eq("week_start", today).limit(1);
      if (error) out.week = "week-plan SQL not run";
      else if (already?.length) out.week = "already sent";
      else {
        const r = await emailWeekPlan(admin, admin, { weekStart: today, today, plantId: null, note: "", senderName: "ระบบ (ส่งอัตโนมัติ)", baseUrl: base });
        if (r.recipients.length) await admin.from("crop_week_plans").insert({ week_start: today, plant_id: null, note: "ส่งอัตโนมัติ", recipients: r.recipients, sent_by: null });
        out.week = { sent: r.recipients.filter((x) => x.ok).length, failed: r.recipients.filter((x) => !x.ok).length, unassigned: r.unassigned };
      }
    } catch (e) {
      out.week = { error: e instanceof Error ? e.message : String(e) };
    }
  }

  return NextResponse.json({ ok: true, ...out });
}
