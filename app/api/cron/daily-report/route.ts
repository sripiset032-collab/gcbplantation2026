import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { appBaseUrl } from "@/lib/email";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { todayInBangkok } from "@/lib/format";
import { runDailyOpsCron } from "@/lib/daily-ops-send";

export const dynamic = "force-dynamic";
// step 57b: PDFs (headless Chrome) + emails can take over 60 s; Hobby with fluid compute allows 300 s
export const maxDuration = 300;

/**
 * Step 46: Vercel Cron (vercel.json "0 0 * * *" = 07:00 Bangkok) with `Authorization: Bearer <CRON_SECRET>`.
 * Step 46c: emails YESTERDAY's operations report once, with the activities PDF + executive YTD PDF attached.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const got = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    // step 62b: Vercel Cron came but the secret is missing / different → leave a note in "ประวัติการส่ง" (never overwrites a send)
    if (/vercel-cron/i.test(request.headers.get("user-agent") ?? "") && serviceKeyStatus() === "ok") {
      const today = todayInBangkok();
      const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      await createAdminClient()
        .from("daily_report_sends")
        .upsert(
          { report_date: yesterday, sent_at: null, note: `อัตโนมัติ 07:00: Vercel เรียกแล้ว แต่ ${secret ? "CRON_SECRET ไม่ตรง" : "ไม่มี CRON_SECRET"} ใน Vercel → ไม่ได้ส่ง`, updated_at: new Date().toISOString() },
          { onConflict: "report_date", ignoreDuplicates: true },
        )
        .then(() => undefined, () => undefined);
    }
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  if (serviceKeyStatus() !== "ok") return NextResponse.json({ ok: false, error: "no service key" }, { status: 500 });
  try {
    const out = await runDailyOpsCron(createAdminClient(), todayInBangkok(), await appBaseUrl());
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
