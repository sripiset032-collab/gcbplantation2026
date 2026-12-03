import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadDeliveries } from "@/lib/deliveries";
import { getPlants, resolvePlant } from "@/lib/plants";
import { DeliveriesView } from "@/components/deliveries/deliveries-view";

export const metadata: Metadata = { title: "ส่งมอบลูกค้า & ใบสั่งซื้อ PO" };

export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const data = await loadDeliveries({ plants, selectedPlant, profile: session.profile });

  return (
    <DeliveriesView
      data={data}
      scopeName={selectedPlant ? selectedPlant.name : "ทุก Plant (ภาพรวมทั้งหมด)"}
      role={session.profile.role}
    />
  );
}
