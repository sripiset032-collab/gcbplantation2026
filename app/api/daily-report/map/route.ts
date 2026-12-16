import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { appBaseUrl } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";
import { loadDailyOps } from "@/lib/daily-ops";
import { buildOpsMapPng } from "@/lib/daily-ops-map";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Step 46: the email's map image built on the fly, for the preview on /daily-report (signed-in users). */
export async function GET(request: NextRequest) {
  await requireSession();
  const date = request.nextUrl.searchParams.get("date") ?? "";
  const plant = request.nextUrl.searchParams.get("plant") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "bad date" }, { status: 400 });
  const d = await loadDailyOps(await createClient(), date);
  const m = d.maps.find((x) => x.plantId === plant);
  const png = m ? await buildOpsMapPng(m, await appBaseUrl()) : null;
  if (!png) return NextResponse.json({ error: "no map" }, { status: 404 });
  return new NextResponse(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "private, max-age=300" } });
}
