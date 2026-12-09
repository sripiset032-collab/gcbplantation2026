import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** One stored NDVI scene: coloured tiles + per-plot class areas. */
export async function GET(request: Request) {
  await requireSession();
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });
  const supabase = await createClient();
  const [scene, stats] = await Promise.all([
    supabase.from("ndvi_scenes").select("id, plant_id, scene_date, tiles, valid_ratio").eq("id", id).single(),
    supabase.from("ndvi_plot_stats").select("*").eq("scene_id", id),
  ]);
  if (scene.error) return NextResponse.json({ ok: false, error: scene.error.message }, { status: 404 });
  return NextResponse.json(
    { ok: true, scene: scene.data, stats: stats.data ?? [] },
    // Stored scenes never change after they are made (a re-fetch creates/overwrites by date).
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
