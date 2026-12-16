import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ndviConfigured } from "@/lib/ndvi-server";
import { canDrawPlots } from "@/lib/roles";
import { pullNdviForPlant } from "@/lib/ndvi-pull";

export const maxDuration = 60;

/** Fetches the newest mostly cloud-free Sentinel-2 NDVI for one plant and stores it. PM / Plantation staff only. */
export async function POST(request: Request) {
  const { profile, userId } = await requireSession();
  if (!canDrawPlots(profile.role)) {
    return NextResponse.json({ ok: false, error: "เฉพาะ Project manager และ Plantation staff เท่านั้น" }, { status: 403 });
  }
  if (!ndviConfigured()) {
    return NextResponse.json(
      { ok: false, error: "ยังไม่ได้ตั้งค่า CDSE_CLIENT_ID และ CDSE_CLIENT_SECRET ใน Vercel (ดูวิธีใน step 22)" },
      { status: 400 },
    );
  }
  const { plantId } = (await request.json().catch(() => ({}))) as { plantId?: string };
  if (!plantId) return NextResponse.json({ ok: false, error: "ไม่ระบุ Plant" }, { status: 400 });

  const supabase = await createClient();
  const r = await pullNdviForPlant(supabase, plantId, userId);
  if (!r.ok) {
    const notFound = r.error.startsWith("ไม่พบภาพ");
    return NextResponse.json(r, { status: notFound ? 200 : 500 });
  }
  if (!r.skipped) revalidatePath("/map");
  return NextResponse.json(r);
}
