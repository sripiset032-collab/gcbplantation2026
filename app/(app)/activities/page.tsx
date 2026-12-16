import type { Metadata } from "next";
import { requireWorkPages } from "@/lib/auth";
import { loadActivities } from "@/lib/activities";
import { getPlants, resolvePlant } from "@/lib/plants";
import { ActivitiesView } from "@/components/activities/activities-view";

export const metadata: Metadata = { title: "ความคืบหน้าแปลง & กิจกรรม" };

export default async function ActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireWorkPages(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const data = await loadActivities({ plants, selectedPlant, profile: session.profile });

  return (
    <ActivitiesView
      data={data}
      scopeName={selectedPlant ? selectedPlant.name : "ทุก Plant (ภาพรวมทั้งหมด)"}
      role={session.profile.role}
      userId={session.userId}
    />
  );
}
