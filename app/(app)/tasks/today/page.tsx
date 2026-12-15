import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadCropTasks } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { TodayView } from "@/components/tasks/today-view";

export const metadata: Metadata = { title: "งานวันนี้" };

/** Step 40: one-tap daily list — what to do today, with ✅ เสร็จ / 🟡 บางส่วน / ✖ ไม่ได้ทำ. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const [{ all }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const supabase = await createClient();
  const data = await loadCropTasks(supabase, { today: todayInBangkok() });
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
    />
  );
}
