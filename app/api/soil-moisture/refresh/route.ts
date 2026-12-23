import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { ndviConfigured } from "@/lib/ndvi-server";
import { canDrawPlots } from "@/lib/roles";
import { pullMoistureForPlant } from "@/lib/soil-moisture-server";

export const maxDuration = 60;

/** Step 59: one batch of radar soil-moisture updates. The page calls it again while `remaining` > 0. */
export async function POST(request: Request) {
  const { profile } = await requireSession();
  if (!canDrawPlots(profile.role))
    return NextResponse.json({ ok: false, error: "เฉพาะ Project manager และ Plantation staff เท่านั้น" }, { status: 403 });
  if (!ndviConfigured())
    return NextResponse.json({ ok: false, error: "ยังไม่ได้ตั้งค่า CDSE_CLIENT_ID และ CDSE_CLIENT_SECRET ใน Vercel" }, { status: 400 });
  if (serviceKeyStatus() !== "ok")
    return NextResponse.json({ ok: false, error: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { plantId?: unknown; skip?: unknown };
  if (typeof body.plantId !== "string") return NextResponse.json({ ok: false, error: "ไม่ระบุ Plant" }, { status: 400 });
  const skip = Array.isArray(body.skip) ? body.skip.filter((x): x is string => typeof x === "string") : [];

  const r = await pullMoistureForPlant(await createClient(), createAdminClient(), body.plantId, { skip });
  if (r.ok && r.updated) revalidatePath("/map/moisture");
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}
