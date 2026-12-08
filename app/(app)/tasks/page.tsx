import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadCropTasks } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { TasksView } from "@/components/tasks/tasks-view";

export const metadata: Metadata = { title: "ปฏิทินงานแปลง" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const supabase = await createClient();
  const data = await loadCropTasks(supabase, { today: todayInBangkok(), plantId: selectedPlant?.id ?? null });

  const { role, assigned_plant_id } = session.profile;
  const writablePlantIds =
    role === "staff" && assigned_plant_id ? [assigned_plant_id] : plants.map((p) => p.id);

  return (
    <TasksView
      data={data}
      scopeName={selectedPlant ? selectedPlant.source || selectedPlant.name : "ทุก Source"}
      role={role}
      userId={session.userId}
      writablePlantIds={writablePlantIds}
    />
  );
}
