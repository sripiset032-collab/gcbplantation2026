import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { ndviConfigured } from "@/lib/ndvi-server";
import { plantsWithBoundaries } from "@/lib/plot-check-run";
import { pullMoistureForPlant, type MoisturePullResult } from "@/lib/soil-moisture-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Step 59: Vercel Cron, every morning 09:30 Bangkok. Only asks Copernicus for plots when there is a new
 * satellite pass (about once a week); plots that do not fit in the time limit continue the next day.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want))
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (serviceKeyStatus() !== "ok") return NextResponse.json({ ok: false, error: "no service key" }, { status: 500 });
  if (!ndviConfigured()) return NextResponse.json({ ok: true, skipped: "CDSE not configured" });

  const admin = createAdminClient();
  const started = Date.now();
  const results: Record<string, MoisturePullResult> = {};
  for (const plantId of await plantsWithBoundaries(admin)) {
    const left = 38_000 - (Date.now() - started);
    if (left < 5_000) break;
    results[plantId] = await pullMoistureForPlant(admin, admin, plantId, { deadlineMs: left });
  }
  const ok = Object.values(results).every((r) => r.ok);
  return NextResponse.json({ ok, results }, { status: ok ? 200 : 500 });
}
