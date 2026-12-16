import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buildNdviSnapshot, type SnapshotTile } from "@/lib/ndvi-snapshot";
import type { PolygonGeometry } from "@/lib/geo";

/**
 * Step 41: PNG of a stored NDVI scene, made on the fly. Used for pulls made
 * before step 41 (no stored file). Outlines are the plots' current boundaries.
 */
export async function GET(request: Request) {
  await requireSession();
  const id = new URL(request.url).searchParams.get("scene");
  if (!id) return NextResponse.json({ ok: false, error: "missing scene" }, { status: 400 });
  const supabase = await createClient();
  const { data: scene, error } = await supabase
    .from("ndvi_scenes")
    .select("id, plant_id, scene_date, tiles")
    .eq("id", id)
    .single();
  if (error || !scene) return NextResponse.json({ ok: false, error: error?.message ?? "not found" }, { status: 404 });
  const { data: rows } = await supabase.from("sub_plots").select("*").eq("plant_id", scene.plant_id);
  const outlines = (rows ?? []).map((r) => r.boundary as PolygonGeometry | null).filter(Boolean) as PolygonGeometry[];
  const png = buildNdviSnapshot((scene.tiles ?? []) as SnapshotTile[], outlines);
  if (!png) return NextResponse.json({ ok: false, error: "ภาพนี้ไม่มีข้อมูล" }, { status: 404 });
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `inline; filename="ndvi-${scene.scene_date}.png"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
