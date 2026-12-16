import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { appBaseUrl } from "@/lib/email";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { todayInBangkok } from "@/lib/format";
import { runMonthlyPlotCheckCron } from "@/lib/plot-check-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Step 44: Vercel Cron (vercel.json) calls this every morning 07:15 Bangkok with `Authorization: Bearer <CRON_SECRET>`.
 * Does nothing until the set day of the month; then pulls NDVI, checks every plot and emails the PMs once.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const got = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (serviceKeyStatus() !== "ok") return NextResponse.json({ ok: false, error: "no service key" }, { status: 500 });
  try {
    const out = await runMonthlyPlotCheckCron(createAdminClient(), todayInBangkok(), await appBaseUrl());
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
