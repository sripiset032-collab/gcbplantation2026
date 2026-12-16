import type { Metadata } from "next";
import { requireSeeSales } from "@/lib/auth";
import { loadDeliveries } from "@/lib/deliveries";
import { loadDeleteRequests } from "@/lib/delivery-requests";
import { getPlants, resolvePlant } from "@/lib/plants";
import { DeliveriesView } from "@/components/deliveries/deliveries-view";

export const metadata: Metadata = { title: "ส่งมอบลูกค้า & ใบสั่งซื้อ PO" };

export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireSeeSales(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const [data, requests] = await Promise.all([
    loadDeliveries({ plants, selectedPlant, profile: session.profile }),
    session.profile.role === "owner" || session.profile.role === "staff"
      ? loadDeleteRequests()
      : Promise.resolve({ ready: false, pending: [], recent: [] }),
  ]);

  return (
    <DeliveriesView
      data={data}
      scopeName={selectedPlant ? selectedPlant.name : "ทุก Plant (ภาพรวมทั้งหมด)"}
      role={session.profile.role}
      userId={session.userId}
      requests={requests}
    />
  );
}
