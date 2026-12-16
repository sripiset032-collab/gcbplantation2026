import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildLatestNdvi, ndviConfigured, type PlotShape } from "@/lib/ndvi-server";
import type { PolygonGeometry } from "@/lib/geo";
import { canDrawPlots } from "@/lib/roles";

export const maxDuration = 60;

/** Fetches the newest mostly cloud-free Sentinel-2 NDVI for one plant and stores it. Owner/admin only. */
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
  const { data, error } = await supabase.from("sub_plots").select("*").eq("plant_id", plantId);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const plots: PlotShape[] = (data ?? [])
    .filter((r) => r.boundary)
    .map((r) => ({
      id: r.id as string,
      boundary: r.boundary as PolygonGeometry,
      areaRai: Number(r.boundary_area_rai ?? r.area_rai ?? 0),
    }));
  if (!plots.length) return NextResponse.json({ ok: true, skipped: true, message: "ยังไม่มีแปลงที่วาดขอบเขต" });

  try {
    const result = await buildLatestNdvi(plots);
    if (!result) {
      return NextResponse.json({ ok: false, error: "ไม่พบภาพ Sentinel-2 ที่เมฆน้อยในช่วง 60 วันที่ผ่านมา" });
    }
    const admin = createAdminClient();
    const { data: scene, error: sErr } = await admin
      .from("ndvi_scenes")
      .upsert(
        {
          plant_id: plantId,
          scene_date: result.date,
          tiles: result.tiles,
          valid_ratio: Math.round(result.validRatio * 10000) / 10000,
          created_by: userId,
          created_at: new Date().toISOString(),
        },
        { onConflict: "plant_id,scene_date" },
      )
      .select("id")
      .single();
    if (sErr || !scene) throw new Error(sErr?.message ?? "บันทึกภาพไม่สำเร็จ");
    await admin.from("ndvi_plot_stats").delete().eq("scene_id", scene.id);
    const { error: stErr } = await admin.from("ndvi_plot_stats").insert(
      result.stats.map((s) => ({
        scene_id: scene.id,
        sub_plot_id: s.subPlotId,
        mean_ndvi: s.meanNdvi,
        good_rai: s.rai.good,
        medium_rai: s.rai.medium,
        low_rai: s.rai.low,
        bare_rai: s.rai.bare,
        other_rai: s.rai.other,
      })),
    );
    if (stErr) throw new Error(stErr.message);
    revalidatePath("/map");
    return NextResponse.json({ ok: true, date: result.date, validRatio: result.validRatio, plots: plots.length });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const hint = /relation .*ndvi_|ndvi_scenes/.test(msg) ? " (ยังไม่ได้รันไฟล์ SQL ของ step 22)" : "";
    return NextResponse.json({ ok: false, error: msg + hint }, { status: 500 });
  }
}
