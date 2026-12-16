import { createClient } from "@/lib/supabase/server";
import { activeCategoryNames, loadExpenseCategories } from "@/lib/expense-categories";
import { todayInBangkok } from "@/lib/format";
import { loadCutCosts, type CutCostMap } from "@/lib/cut-cost";
import { cutterNames, loadFuelMachines, loadFuelPurposes, parseAllocation, vehicleTypeMap, type FuelAllocation, type FuelPurpose, type VehicleType } from "@/lib/fuel";
import type { Plant, Profile } from "@/lib/types";
import { parsePlotSplit, type SplitMode } from "@/lib/expense-split";
import { canRecordMoney, writablePlantIdsOf } from "@/lib/roles";

export interface ExpenseItem {
  id: string;
  expenseDate: string;
  plantId: string;
  plantName: string;
  plantCode: string;
  subPlotId: string | null;
  subPlotName: string | null;
  stageName: string | null;
  category: string;
  description: string;
  amount: number;
  receiptUrl: string | null;
  verified: boolean;
  verifiedByName: string | null;
  verifiedAt: string | null;
  locked: boolean;
  createdBy: string | null;
  creatorName: string | null;
  createdAt: string;
  /** Set when this is the automatic ค่าหญ้า row of a sale (step 16) */
  deliveryId: string | null;
  /** Step 31: เลขที่ใบส่งสินค้า (DN) ของรายการอัตโนมัติ */
  dnNumber: string | null;
  /** Fuel details (step 19), null for other categories */
  fuelType: string | null;
  fuelPricePerLiter: number | null;
  fuelAllocation: FuelAllocation[];
  /** Step 24: split over several plots (null = one plot or overhead) */
  plotSplit: { mode: SplitMode; plots: { subPlotId: string; name: string; percent: number | null; tons: number | null; share: number; amount: number }[] } | null;
}

export interface ExpenseFormOptions {
  plants: { id: string; name: string }[];
  subPlots: { id: string; plantId: string; name: string }[];
  /** Active expense categories, in display order */
  categories: string[];
  /** Active machines offered in the fuel allocation section */
  fuelMachines: string[];
  /** Machines counted as the cutting truck (step 20) */
  cutters: string[];
  /** machine → ประเภทรถ, used to pre-pick "ใช้ทำอะไร" (step 30) */
  machineTypes: Record<string, VehicleType>;
  /** งานที่ใช้น้ำมัน (step 30c, editable in settings) */
  purposes: FuelPurpose[];
  /** ค่าตัด บาท/ตัน by date (step 20) */
  cutCosts: CutCostMap;
}

export interface ExpensesData {
  today: string;
  /** Server time used to evaluate the 24-hour lock */
  now: string;
  expenses: ExpenseItem[];
  form: ExpenseFormOptions;
  /** Sub-plots in scope, for the ledger filter */
  filterSubPlots: { id: string; label: string }[];
  /** Every category (including hidden ones) for the ledger filter */
  filterCategories: string[];
  truncated: boolean;
}

interface ExpenseRow {
  id: string;
  expense_date: string;
  plant_id: string;
  sub_plot_id: string | null;
  stage_name: string | null;
  category: string;
  description: string;
  amount: number | string;
  receipt_url: string | null;
  verified: boolean;
  verified_by: string | null;
  verified_at: string | null;
  locked: boolean;
  created_by: string | null;
  created_at: string;
  delivery_id?: string | null;
  fuel_type?: string | null;
  fuel_price_per_liter?: number | string | null;
  fuel_allocation?: unknown;
  plot_split?: unknown;
}

const LIMIT = 2000;

export async function loadExpenses(options: {
  plants: Plant[];
  selectedPlant: Plant | null;
  profile: Profile;
}): Promise<ExpensesData> {
  const { plants, selectedPlant, profile } = options;
  const supabase = await createClient();

  let query = supabase
    .from("expenses")
    .select("*")
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (selectedPlant) query = query.eq("plant_id", selectedPlant.id);

  const [expenseRes, subPlotRes, profileRes, categoryList, machineList, cut, purposeList] = await Promise.all([
    query,
    supabase.from("sub_plots").select("id, plant_id, name").order("name"),
    supabase.from("profiles").select("id, full_name"),
    loadExpenseCategories(supabase),
    loadFuelMachines(supabase),
    loadCutCosts(supabase),
    loadFuelPurposes(supabase),
  ]);
  const firstError = expenseRes.error ?? subPlotRes.error ?? profileRes.error;
  if (firstError) throw new Error(`โหลดข้อมูลค่าใช้จ่ายไม่สำเร็จ: ${firstError.message}`);

  // Step 31: เลขที่ DN ของรายการค่าหญ้าอัตโนมัติ (โหลดครั้งเดียว ไม่ยิงต่อแถว)
  const deliveryIds = [...new Set(((expenseRes.data ?? []) as ExpenseRow[]).map((e) => e.delivery_id).filter((x): x is string => Boolean(x)))];
  const dnById = new Map<string, string>();
  // Speed-up: all chunks at once instead of one after another
  const chunks: string[][] = [];
  for (let i = 0; i < deliveryIds.length; i += 200) chunks.push(deliveryIds.slice(i, i + 200));
  const dnResults = await Promise.all(chunks.map((c) => supabase.from("deliveries").select("id, dn_number").in("id", c)));
  for (const { data: dns } of dnResults)
    for (const d of (dns ?? []) as { id: string; dn_number: string | null }[]) if (d.dn_number) dnById.set(d.id, d.dn_number);

  const plantById = new Map(plants.map((p) => [p.id, p]));
  const subPlots = (subPlotRes.data ?? []) as { id: string; plant_id: string; name: string }[];
  const subPlotById = new Map(subPlots.map((s) => [s.id, s]));
  const names = new Map((profileRes.data ?? []).map((p) => [p.id as string, (p.full_name as string) || null]));
  const rows = (expenseRes.data ?? []) as ExpenseRow[];

  const expenses: ExpenseItem[] = rows.map((e) => ({
    id: e.id,
    expenseDate: e.expense_date.slice(0, 10),
    plantId: e.plant_id,
    plantName: plantById.get(e.plant_id)?.name ?? "",
    plantCode: plantById.get(e.plant_id)?.code ?? "",
    subPlotId: e.sub_plot_id,
    subPlotName: e.sub_plot_id ? (subPlotById.get(e.sub_plot_id)?.name ?? "") : null,
    stageName: e.stage_name,
    category: e.category,
    description: e.description,
    amount: Number(e.amount) || 0,
    receiptUrl: e.receipt_url,
    verified: e.verified,
    verifiedByName: e.verified_by ? (names.get(e.verified_by) ?? null) : null,
    verifiedAt: e.verified_at,
    locked: e.locked,
    createdBy: e.created_by,
    creatorName: e.created_by ? (names.get(e.created_by) ?? null) : null,
    createdAt: e.created_at,
    deliveryId: e.delivery_id ?? null,
    dnNumber: e.delivery_id ? (dnById.get(e.delivery_id) ?? null) : null,
    fuelType: e.fuel_type ?? null,
    fuelPricePerLiter: e.fuel_price_per_liter == null ? null : Number(e.fuel_price_per_liter) || null,
    fuelAllocation: parseAllocation(e.fuel_allocation),
    plotSplit: (() => {
      const s = parsePlotSplit(e.plot_split);
      if (!s) return null;
      const amount = Number(e.amount) || 0;
      return {
        mode: s.mode,
        plots: s.plots.map((p) => ({
          subPlotId: p.sub_plot_id,
          name: subPlotById.get(p.sub_plot_id)?.name ?? "",
          percent: p.percent,
          tons: p.tons,
          share: p.share,
          amount: Math.round(amount * p.share * 100) / 100,
        })),
      };
    })(),
  }));

  // Step 43: ตรงกับสิทธิ์ในฐานข้อมูล (ผู้บริหาร/ฝ่ายบัญชี = บันทึกไม่ได้)
  const writableIds = new Set(canRecordMoney(profile.role) ? writablePlantIdsOf(profile, plants) : []);
  const writablePlants = plants.filter((p) => writableIds.has(p.id));

  const multiPlant = !selectedPlant && plants.length > 1;
  const filterSubPlots = subPlots
    .filter((s) => !selectedPlant || s.plant_id === selectedPlant.id)
    .map((s) => ({ id: s.id, label: multiPlant ? `${plantById.get(s.plant_id)?.code ?? ""} · ${s.name}` : s.name }));

  return {
    today: todayInBangkok(),
    now: new Date().toISOString(),
    expenses,
    form: {
      plants: writablePlants.map((p) => ({ id: p.id, name: p.name })),
      subPlots: subPlots
        .filter((s) => writablePlants.some((p) => p.id === s.plant_id))
        .map((s) => ({ id: s.id, plantId: s.plant_id, name: s.name })),
      categories: activeCategoryNames(categoryList.categories),
      fuelMachines: machineList.machines.filter((m) => m.active).map((m) => m.name),
      cutters: cutterNames(machineList),
      machineTypes: vehicleTypeMap(machineList),
      purposes: purposeList.list,
      cutCosts: cut.days,
    },
    filterSubPlots,
    filterCategories: [
      ...categoryList.categories.map((c) => c.name),
      ...[...new Set(expenses.map((e) => e.category))].filter((c) => !categoryList.categories.some((x) => x.name === c)),
    ],
    truncated: rows.length >= LIMIT,
  };
}
