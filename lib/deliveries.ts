import { createClient } from "@/lib/supabase/server";
import { loadCustomers, type Customer } from "@/lib/customers";
import { loadDocumentSettings } from "@/lib/document-settings";
import { todayInBangkok } from "@/lib/format";
import { loadCutCosts, type CutCostMap } from "@/lib/cut-cost";
import type { Plant, Profile } from "@/lib/types";
import { canRecordMoney, writablePlantIdsOf } from "@/lib/roles";

export interface DeliveryItem {
  id: string;
  dnNumber: string;
  deliveryDate: string;
  plantId: string;
  plantName: string;
  plantCode: string;
  subPlotId: string;
  /** All plot names, e.g. "A1-1 (10 ตัน), A1-2 (5 ตัน)" when the sale is split */
  subPlotName: string;
  /** Step 20b: tons per plot (one entry when not split); step 65: tonsEstimated = ไม่ได้ใส่ตัน ระบบแบ่งให้ */
  plots: { subPlotId: string; name: string; tons: number; tonsEstimated: boolean; rai: number | null }[];
  /** Step 24: ไร่ที่ตัด (ภายใน) */
  cutRai: number | null;
  customerBranch: string | null;
  customerAddress: string | null;
  customerId: string | null;
  customerCode: string | null;
  customerName: string;
  product: string;
  /** ผู้ตัดหญ้า (step 20): 'วิสาหกิจ' | 'SCG' | null */
  cutBy: string | null;
  truckPlate: string;
  netWeightTons: number;
  pricePerTon: number;
  totalAmount: number;
  ticketUrl: string | null;
  /** Step 64: ใบชั่งใบที่ 2 */
  ticketUrl2: string | null;
  poNumber: string | null;
  poDocumentUrl: string | null;
  poStatus: string;
  ticketNo: string | null;
  deliveryPhotoUrl: string | null;
  paymentDueDate: string | null;
  paymentSlipUrl: string | null;
  paymentPaidAt: string | null;
  paymentAmount: number | null;
  paymentRef: string | null;
  paymentMemo: string | null;
  createdBy: string | null;
  creatorName: string | null;
  createdAt: string;
}

export interface DeliveriesData {
  today: string;
  deliveries: DeliveryItem[];
  form: {
    /** grassRate / scgRate: ค่าหญ้า บาท/ตัน (scgRate set = ask who cut) */
    plants: { id: string; name: string; grassRate?: number | null; scgRate?: number | null }[];
    subPlots: { id: string; plantId: string; name: string }[];
  };
  /** ค่าตัด บาท/ตัน by date, from the cutting truck's fuel (step 20) */
  cutCosts: CutCostMap;
  /** Known customers with their most recent price/ton, for autofill */
  customers: { name: string; product: string; lastPrice: number }[];
  filterSubPlots: { id: string; label: string }[];
  truncated: boolean;
  /** Customer master (empty until the step-9 SQL is run) */
  customerList: Customer[];
  /** Default days from delivery to payment due date (document settings) */
  paymentTermsDays: number;
  /** Step 28: monthly sales targets (step 25b) from last year on; empty if the table is missing */
  salesTargets: { month: string; plantId: string; product: string; tons: number; amount: number }[];
}

interface DeliveryRow {
  id: string;
  dn_number: string;
  delivery_date: string;
  plant_id: string;
  sub_plot_id: string;
  customer_id?: string | null;
  customer_name: string;
  product: string | null;
  cut_by?: string | null;
  cut_rai?: number | string | null;
  customer_branch?: string | null;
  customer_address?: string | null;
  truck_plate: string;
  net_weight_tons: number | string;
  price_per_ton: number | string;
  total_amount: number | string;
  weighbridge_ticket_url: string | null;
  weighbridge_ticket_url_2?: string | null;
  po_number: string | null;
  po_document_url: string | null;
  po_status: string;
  ticket_no?: string | null;
  delivery_photo_url?: string | null;
  payment_due_date?: string | null;
  payment_slip_url?: string | null;
  payment_paid_at?: string | null;
  payment_amount?: number | string | null;
  payment_ref?: string | null;
  payment_memo?: string | null;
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
    .select("*")
    .order("delivery_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (selectedPlant) query = query.eq("plant_id", selectedPlant.id);

  const [deliveryRes, subPlotRes, profileRes, docSettings, customerList, cut, splitRes, targetRes] = await Promise.all([
    query,
    supabase.from("sub_plots").select("id, plant_id, name").order("name"),
    supabase.from("profiles").select("id, full_name"),
    loadDocumentSettings(supabase),
    loadCustomers(supabase),
    loadCutCosts(supabase),
    supabase.from("delivery_plots").select("*"),
    supabase
      .from("sales_targets")
      .select("month, plant_id, product, target_tons, target_amount")
      .gte("month", `${Number(todayInBangkok().slice(0, 4)) - 1}-01-01`),
  ]);
  const customerById = new Map(customerList.map((c) => [c.id, c]));
  const firstError = deliveryRes.error ?? subPlotRes.error ?? profileRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลการส่งมอบไม่สำเร็จ: ${firstError.message}`);

  const plantById = new Map(plants.map((p) => [p.id, p]));
  const subPlots = (subPlotRes.data ?? []) as { id: string; plant_id: string; name: string }[];
  const subPlotById = new Map(subPlots.map((s) => [s.id, s]));
  const names = new Map((profileRes.data ?? []).map((p) => [p.id as string, (p.full_name as string) || null]));
  const rows = (deliveryRes.data ?? []) as DeliveryRow[];
  // Missing table (SQL 20b not run yet) = no splits
  const splits = new Map<string, { subPlotId: string; name: string; tons: number; tonsEstimated: boolean; rai: number | null }[]>();
  for (const x of (splitRes.error ? [] : (splitRes.data ?? [])) as { delivery_id: string; sub_plot_id: string; tons: number | string; tons_estimated?: boolean; rai?: number | string | null }[]) {
    const list = splits.get(x.delivery_id) ?? [];
    list.push({ subPlotId: x.sub_plot_id, name: subPlotById.get(x.sub_plot_id)?.name ?? "", tons: num(x.tons), tonsEstimated: Boolean(x.tons_estimated), rai: x.rai == null ? null : num(x.rai) });
    splits.set(x.delivery_id, list);
  }
  const tonFmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 3 });

  const deliveries: DeliveryItem[] = rows.map((d) => ({
    id: d.id,
    dnNumber: d.dn_number,
    deliveryDate: d.delivery_date.slice(0, 10),
    plantId: d.plant_id,
    plantName: plantById.get(d.plant_id)?.name ?? "",
    plantCode: plantById.get(d.plant_id)?.code ?? "",
    subPlotId: d.sub_plot_id,
    plots: splits.get(d.id)?.sort((a, b) => b.tons - a.tons) ?? [
      { subPlotId: d.sub_plot_id, name: subPlotById.get(d.sub_plot_id)?.name ?? "", tons: num(d.net_weight_tons), tonsEstimated: false, rai: d.cut_rai == null ? null : num(d.cut_rai) },
    ],
    cutRai: d.cut_rai == null ? null : num(d.cut_rai),
    customerBranch: d.customer_branch ?? null,
    customerAddress: d.customer_address ?? null,
    subPlotName: splits.has(d.id)
      ? splits
          .get(d.id)!
          .map((x) => `${x.name} (${x.tonsEstimated ? "≈ " : ""}${tonFmt.format(x.tons)} ตัน)`)
          .join(", ")
      : (subPlotById.get(d.sub_plot_id)?.name ?? ""),
    customerId: d.customer_id ?? null,
    customerCode: d.customer_id ? (customerById.get(d.customer_id)?.code ?? null) : null,
    customerName: d.customer_name,
    product: d.product ?? "หญ้าสดสับ",
    cutBy: d.cut_by ?? null,
    truckPlate: d.truck_plate,
    netWeightTons: num(d.net_weight_tons),
    pricePerTon: num(d.price_per_ton),
    totalAmount: num(d.total_amount),
    ticketUrl: d.weighbridge_ticket_url,
    ticketUrl2: d.weighbridge_ticket_url_2 ?? null,
    poNumber: d.po_number,
    poDocumentUrl: d.po_document_url,
    poStatus: d.po_status,
    ticketNo: d.ticket_no ?? null,
    deliveryPhotoUrl: d.delivery_photo_url ?? null,
    paymentDueDate: d.payment_due_date ? String(d.payment_due_date).slice(0, 10) : null,
    paymentSlipUrl: d.payment_slip_url ?? null,
    paymentPaidAt: d.payment_paid_at ?? null,
    paymentAmount: d.payment_amount === null || d.payment_amount === undefined ? null : num(d.payment_amount),
    paymentRef: d.payment_ref ?? null,
    paymentMemo: d.payment_memo ?? null,
    createdBy: d.created_by,
    creatorName: d.created_by ? (names.get(d.created_by) ?? null) : null,
    createdAt: d.created_at,
  }));

  // most recent price per customer (rows are newest first)
  const customers = new Map<string, { name: string; product: string; lastPrice: number }>();
  for (const d of deliveries) {
    const key = `${d.customerName}|${d.product}`;
    if (!customers.has(key)) customers.set(key, { name: d.customerName, product: d.product, lastPrice: d.pricePerTon });
  }

  // Step 43: ตรงกับสิทธิ์ในฐานข้อมูล (ผู้บริหาร/ฝ่ายบัญชี = บันทึกไม่ได้)
  const writableIds = new Set(canRecordMoney(profile.role) ? writablePlantIdsOf(profile, plants) : []);
  const writablePlants = plants.filter((p) => writableIds.has(p.id));
  const multiPlant = !selectedPlant && plants.length > 1;

  return {
    today: todayInBangkok(),
    deliveries,
    form: {
      plants: writablePlants.map((p) => {
        const extra = p as Plant & { grass_cost_per_ton?: unknown; grass_cost_scg_per_ton?: unknown };
        const rate = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
        return { id: p.id, name: p.name, grassRate: rate(extra.grass_cost_per_ton), scgRate: rate(extra.grass_cost_scg_per_ton) };
      }),
      subPlots: subPlots
        .filter((s) => writablePlants.some((p) => p.id === s.plant_id))
        .map((s) => ({ id: s.id, plantId: s.plant_id, name: s.name })),
    },
    customers: [...customers.values()],
    filterSubPlots: subPlots
      .filter((s) => !selectedPlant || s.plant_id === selectedPlant.id)
      .map((s) => ({ id: s.id, label: multiPlant ? `${plantById.get(s.plant_id)?.code ?? ""} · ${s.name}` : s.name })),
    truncated: rows.length >= LIMIT,
    paymentTermsDays: docSettings.payment_terms_days,
    cutCosts: cut.days,
    customerList,
    salesTargets: (targetRes.error ? [] : (targetRes.data ?? []))
      .map((t) => ({
        month: String(t.month).slice(0, 7),
        plantId: t.plant_id as string,
        product: t.product as string,
        tons: num(t.target_tons),
        amount: num(t.target_amount),
      }))
      .filter((t) => !selectedPlant || t.plantId === selectedPlant.id),
  };
}
