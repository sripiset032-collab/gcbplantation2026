"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";

export interface SurveyPoint {
  id: string;
  lng: number;
  lat: number;
  heightM: number;
  accuracyM: number | null;
  source: "gps" | "pin";
  createdAt: string;
}

export interface HeightSurvey {
  id: string;
  subPlotId: string;
  plantId: string;
  surveyDate: string;
  note: string;
  createdBy: string | null;
  creatorName: string | null;
  points: SurveyPoint[];
}

const SQL_HINT = "ยังไม่ได้รันไฟล์ SQL ของ step 22 (step22-growth.sql) ใน Supabase";

function dbError(error: { code?: string; message: string }) {
  if (error.code === "42P01" || error.code === "PGRST205") return SQL_HINT;
  return thaiDbError(error);
}

/** All survey rounds of one sub-plot with their points, newest first. */
export async function getPlotSurveys(
  subPlotId: string,
): Promise<{ ok: true; surveys: HeightSurvey[] } | { ok: false; error: string }> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("height_surveys")
    .select("*, height_points(*)")
    .eq("sub_plot_id", subPlotId)
    .order("survey_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: dbError(error) };

  const creatorIds = [...new Set((data ?? []).map((s) => s.created_by).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (creatorIds.length) {
    const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", creatorIds);
    for (const p of profs ?? []) names.set(p.id, p.full_name);
  }

  type PointRow = { id: string; lng: number; lat: number; height_m: number | string; accuracy_m: number | string | null; source: "gps" | "pin"; created_at: string };
  return {
    ok: true,
    surveys: (data ?? []).map((s) => ({
      id: s.id,
      subPlotId: s.sub_plot_id,
      plantId: s.plant_id,
      surveyDate: s.survey_date,
      note: s.note ?? "",
      createdBy: s.created_by,
      creatorName: s.created_by ? (names.get(s.created_by) ?? null) : null,
      points: ((s.height_points ?? []) as PointRow[])
        .map((p) => ({
          id: p.id,
          lng: Number(p.lng),
          lat: Number(p.lat),
          heightM: Number(p.height_m),
          accuracyM: p.accuracy_m == null ? null : Number(p.accuracy_m),
          source: p.source,
          createdAt: p.created_at,
        }))
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
    })),
  };
}

export async function startSurvey(input: {
  subPlotId: string;
  surveyDate: string;
  note: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { userId } = await requireSession();
  const supabase = await createClient();
  const { data: sp, error: spErr } = await supabase.from("sub_plots").select("plant_id").eq("id", input.subPlotId).single();
  if (spErr || !sp) return { ok: false, error: "ไม่พบแปลงย่อย" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.surveyDate)) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
  const { data, error } = await supabase
    .from("height_surveys")
    .insert({
      plant_id: sp.plant_id,
      sub_plot_id: input.subPlotId,
      survey_date: input.surveyDate,
      note: input.note.trim() || null,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: dbError(error) };
  return { ok: true, id: data.id };
}

export async function addHeightPoint(input: {
  surveyId: string;
  lng: number;
  lat: number;
  heightM: number;
  accuracyM: number | null;
  source: "gps" | "pin";
}): Promise<{ ok: true; id: string; createdAt: string } | { ok: false; error: string }> {
  const { userId } = await requireSession();
  const { lng, lat, heightM } = input;
  if (![lng, lat, heightM].every(Number.isFinite) || heightM < 0 || heightM > 8) {
    return { ok: false, error: "ความสูงต้องอยู่ระหว่าง 0 ถึง 8 เมตร" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("height_points")
    .insert({
      survey_id: input.surveyId,
      lng,
      lat,
      height_m: Math.round(heightM * 100) / 100,
      accuracy_m: input.accuracyM == null ? null : Math.round(input.accuracyM * 10) / 10,
      source: input.source,
      created_by: userId,
    })
    .select("id, created_at")
    .single();
  if (error) return { ok: false, error: dbError(error) };
  return { ok: true, id: data.id, createdAt: data.created_at };
}

export async function deleteHeightPoint(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("height_points").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: dbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  return { ok: true };
}

export async function deleteSurvey(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("height_surveys").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: dbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath("/map");
  return { ok: true };
}
