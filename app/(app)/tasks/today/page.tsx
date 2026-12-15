import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadCropTasks } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { parseDayPlan } from "@/lib/day-plan";
import { TodayView } from "@/components/tasks/today-view";

export const metadata: Metadata = { title: "งานวันนี้" };

/** Step 40: one-tap daily list — what to do today, with ✅ เสร็จ / 🟡 บางส่วน / ✖ ไม่ได้ทำ. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const [{ all }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const supabase = await createClient();
  const today = todayInBangkok();
  const [data, planRes, extraRes] = await Promise.all([
    loadCropTasks(supabase, { today }),
    supabase.from("crop_day_plans").select("*").eq("plan_date", today).maybeSingle(),
    supabase.from("crop_task_reports").select("day_extra_id, result, actual_qty").eq("report_date", today).not("day_extra_id", "is", null),
  ]);
  const extraResults: Record<string, { result: string; actualQty: number | null }> = {};
  for (const r of (extraRes.error ? [] : extraRes.data ?? []) as { day_extra_id: string; result: string; actual_qty: number | null }[])
    extraResults[r.day_extra_id] = { result: r.result, actualQty: r.actual_qty === null ? null : Number(r.actual_qty) };
  const plan = planRes.error ? null : parseDayPlan(planRes.data as Record<string, unknown> | null);
  const { role, assigned_plant_id } = session.profile;
  const writablePlantIds = role === "staff" && assigned_plant_id ? [assigned_plant_id] : plants.map((p) => p.id);
  return (
    <TodayView
      data={data}
      userId={session.userId}
      userName={session.profile.full_name || ""}
      role={role}
      writablePlantIds={writablePlantIds}
      plants={plants.filter((p) => writablePlantIds.includes(p.id)).map((p) => ({ id: p.id, name: p.source || p.name }))}
      initialAll={all === "1"}
      dayExtras={plan?.extras ?? []}
      dayNote={plan?.note ?? ""}
      extraResults={extraResults}
    />
  );
}
