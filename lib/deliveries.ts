import { createClient } from "@/lib/supabase/server";
import { todayInBangkok } from "@/lib/format";
import type { Plant, Profile } from "@/lib/types";

export interface DeliveryItem {
  id: string;
  dnNumber: string;
  deliveryDate: string;
  plantId: string;
  plantName: string;
  plantCode: string;
  subPlotId: string;
  subPlotName: string;
  customerName: string;
  truckPlate: string;
  netWeightTons: number;
  pricePerTon: number;
  totalAmount: number;
  ticketUrl: string | null;
  poNumber: string | null;
  poDocumentUrl: string | null;
  poStatus: string;
  createdBy: string | null;
  creatorName: string | null;
  createdAt: string;
}

export interface DeliveriesData {
  today: string;
  deliveries: DeliveryItem[];
  form: {
    plants: { id: string; name: string }[];
    subPlots: { id: string; plantId: string; name: string }[];
  };
  /** Known customers with their most recent price/ton, for autofill */
  customers: { name: string; lastPrice: number }[];
  filterSubPlots: { id: string; label: string }[];
  truncated: boolean;
}

interface DeliveryRow {
  id: string;
  dn_number: string;
  delivery_date: string;
  plant_id: string;
  sub_plot_id: string;
  customer_name: string;
  truck_plate: string;
  net_weight_tons: number | string;
  price_per_ton: number | string;
  total_amount: number | string;
  weighbridge_ticket_url: string | null;
  po_number: string | null;
  po_document_url: string | null;
  po_status: string;
  created_by: string | null;
  created_at: string;
}

const LIMIT = 2000;
const num = (v: unknown) => Number(v) || 0;

export async function loadDeliveries(options: {
  plants: Plant[];
  selectedPlant: Plant | null;
  profile: Profile;
}): Promise<DeliveriesData> {
  const { plants, selectedPlant, profile } = options;
  const supabase = await createClient();

  let query = supabase
    .from("deliveries")
    .select(
      "id, dn_number, delivery_date, plant_id, sub_plot_id, customer_name, truck_plate, net_weight_tons, price_per_ton, total_amount, weighbridge_ticket_url, po_number, po_document_url, po_status, created_by, created_at",
    )
    .order("delivery_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (selectedPlant) query = query.eq("plant_id", selectedPlant.id);

  const [deliveryRes, subPlotRes, profileRes] = await Promise.all([
    query,
    supabase.from("sub_plots").select("id, plant_id, name").order("name"),
    supabase.from("profiles").select("id, full_name"),
  ]);
  const firstError = deliveryRes.error ?? subPlotRes.error ?? profileRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลการส่งมอบไม่สำเร็จ: ${firstError.message}`);

  const plantById = new Map(plants.map((p) => [p.id, p]));
  const subPlots = (subPlotRes.data ?? []) as { id: string; plant_id: string; name: string }[];
  const subPlotById = new Map(subPlots.map((s) => [s.id, s]));
  const names = new Map((profileRes.data ?? []).map((p) => [p.id as string, (p.full_name as string) || null]));
  const rows = (deliveryRes.data ?? []) as DeliveryRow[];

  const deliveries: DeliveryItem[] = rows.map((d) => ({
    id: d.id,
    dnNumber: d.dn_number,
    deliveryDate: d.delivery_date.slice(0, 10),
    plantId: d.plant_id,
    plantName: plantById.get(d.plant_id)?.name ?? "",
    plantCode: plantById.get(d.plant_id)?.code ?? "",
    subPlotId: d.sub_plot_id,
    subPlotName: subPlotById.get(d.sub_plot_id)?.name ?? "",
    customerName: d.customer_name,
    truckPlate: d.truck_plate,
    netWeightTons: num(d.net_weight_tons),
    pricePerTon: num(d.price_per_ton),
    totalAmount: num(d.total_amount),
    ticketUrl: d.weighbridge_ticket_url,
    poNumber: d.po_number,
    poDocumentUrl: d.po_document_url,
    poStatus: d.po_status,
    createdBy: d.created_by,
    creatorName: d.created_by ? (names.get(d.created_by) ?? null) : null,
    createdAt: d.created_at,
  }));

  // most recent price per customer (rows are newest first)
  const customers = new Map<string, number>();
  for (const d of deliveries) if (!customers.has(d.customerName)) customers.set(d.customerName, d.pricePerTon);

  const writablePlants =
    profile.role === "staff" && profile.assigned_plant_id
      ? plants.filter((p) => p.id === profile.assigned_plant_id)
      : plants;
  const multiPlant = !selectedPlant && plants.length > 1;

  return {
    today: todayInBangkok(),
    deliveries,
    form: {
      plants: writablePlants.map((p) => ({ id: p.id, name: p.name })),
      subPlots: subPlots
        .filter((s) => writablePlants.some((p) => p.id === s.plant_id))
        .map((s) => ({ id: s.id, plantId: s.plant_id, name: s.name })),
    },
    customers: [...customers.entries()].map(([name, lastPrice]) => ({ name, lastPrice })),
    filterSubPlots: subPlots
      .filter((s) => !selectedPlant || s.plant_id === selectedPlant.id)
      .map((s) => ({ id: s.id, label: multiPlant ? `${plantById.get(s.plant_id)?.code ?? ""} · ${s.name}` : s.name })),
    truncated: rows.length >= LIMIT,
  };
}
