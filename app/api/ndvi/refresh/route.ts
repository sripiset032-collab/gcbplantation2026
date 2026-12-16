import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildLatestNdvi, ndviConfigured, type PlotShape } from "@/lib/ndvi-server";
import type { PolygonGeometry } from "@/lib/geo";
import { canDrawPlots } from "@/lib/roles";
import { buildNdviSnapshot } from "@/lib/ndvi-snapshot";
import { STORAGE_BUCKET } from "@/lib/constants";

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
    const pull = await recordPull({
      admin,
      plantId,
      sceneId: scene.id as string,
      userId,
      result,
      plots,
    });
    revalidatePath("/map");
    return NextResponse.json({
      ok: true,
      date: result.date,
      validRatio: result.validRatio,
      plots: plots.length,
      snapshotUrl: pull.snapshotUrl,
      pullNote: pull.note,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const hint = /relation .*ndvi_|ndvi_scenes/.test(msg) ? " (ยังไม่ได้รันไฟล์ SQL ของ step 22)" : "";
    return NextResponse.json({ ok: false, error: msg + hint }, { status: 500 });
  }
}

/**
 * Step 41: every pull is logged with its date and a PNG snapshot in storage, so
 * earlier pulls can be opened again. Never fails the pull itself: before the
 * step 41 SQL is run (no ndvi_pulls table) it just skips the log.
 */
async function recordPull({
  admin,
  plantId,
  sceneId,
  userId,
  result,
  plots,
}: {
  admin: ReturnType<typeof createAdminClient>;
  plantId: string;
  sceneId: string;
  userId: string;
  result: NonNullable<Awaited<ReturnType<typeof buildLatestNdvi>>>;
  plots: PlotShape[];
}): Promise<{ snapshotUrl: string | null; note: string | null }> {
  const pulledAt = new Date();
  // Bangkok time in the file name, e.g. 2026-12-16_1324
  const local = new Date(pulledAt.getTime() + 7 * 3600_000).toISOString();
  const stamp = `${local.slice(0, 10)}_${local.slice(11, 13)}${local.slice(14, 16)}`;

  let snapshotPath: string | null = null;
  let snapshotUrl: string | null = null;
  let note: string | null = null;
  try {
    const png = buildNdviSnapshot(
      result.tiles,
      plots.map((p) => p.boundary),
    );
    if (png) {
      snapshotPath = `ndvi/${plantId}/scene-${result.date}_pulled-${stamp}.png`;
      const { error } = await admin.storage
        .from(STORAGE_BUCKET)
        .upload(snapshotPath, png, { contentType: "image/png", upsert: true });
      if (error) {
        note = `บันทึกภาพไม่สำเร็จ: ${error.message}`;
        snapshotPath = null;
      } else {
        snapshotUrl = admin.storage.from(STORAGE_BUCKET).getPublicUrl(snapshotPath).data.publicUrl;
      }
    }
  } catch (e) {
    note = `สร้างภาพไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`;
  }

  // Area-weighted mean NDVI and class totals over all plots of this pull
  const totals = { good: 0, medium: 0, low: 0, bare: 0, other: 0 };
  let wSum = 0;
  let nSum = 0;
  for (const st of result.stats) {
    const rai = st.rai.good + st.rai.medium + st.rai.low + st.rai.bare + st.rai.other;
    totals.good += st.rai.good;
    totals.medium += st.rai.medium;
    totals.low += st.rai.low;
    totals.bare += st.rai.bare;
    totals.other += st.rai.other;
    if (st.meanNdvi != null && rai > 0) {
      wSum += rai;
      nSum += st.meanNdvi * rai;
    }
  }
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const { error } = await admin.from("ndvi_pulls").insert({
    plant_id: plantId,
    scene_id: sceneId,
    scene_date: result.date,
    pulled_at: pulledAt.toISOString(),
    pulled_by: userId,
    plots: plots.length,
    valid_ratio: Math.round(result.validRatio * 10000) / 10000,
    mean_ndvi: wSum > 0 ? Math.round((nSum / wSum) * 1000) / 1000 : null,
    class_rai: {
      good: round2(totals.good),
      medium: round2(totals.medium),
      low: round2(totals.low),
      bare: round2(totals.bare),
      other: round2(totals.other),
    },
    snapshot_path: snapshotPath,
    snapshot_url: snapshotUrl,
  });
  if (error) note = note ?? (/ndvi_pulls/.test(error.message) ? "ยังไม่ได้รัน SQL ของ step 41 (ประวัติการดึง)" : error.message);
  return { snapshotUrl, note };
}
