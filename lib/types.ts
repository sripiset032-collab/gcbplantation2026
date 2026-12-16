export type Role = "owner" | "executive" | "staff" | "admin" | "accounting";

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  assigned_plant_id: string | null;
}

export interface Plant {
  id: string;
  code: string;
  name: string;
  location: string | null;
  manager_name: string | null;
  /** Name customers see on the delivery note, e.g. "Plant 1" */
  dn_label: string | null;
  /** Source shown on the delivery note, e.g. "ห้วยแร่" */
  source: string | null;
}

/** Row of view public.v_plant_summary */
export interface PlantSummaryRow {
  plant_id: string;
  code: string;
  name: string;
  location: string | null;
  manager_name: string | null;
  sub_plot_count: number;
  total_area_rai: number;
  total_budget: number;
  target_tons: number;
  target_revenue: number;
  sub_plot_cost: number;
  overhead_cost: number;
  total_cost: number;
  delivered_tons: number;
  actual_revenue: number;
  avg_actual_percent: number;
  avg_plan_percent: number;
}

/** Row of view public.v_sub_plot_summary */
export interface SubPlotSummaryRow {
  sub_plot_id: string;
  plant_id: string;
  plant_code: string;
  plant_name: string;
  name: string;
  crop_type: string;
  area_rai: number;
  budget: number;
  target_tons: number;
  target_revenue: number;
  planting_date: string | null;
  harvest_status_note: string | null;
  overall_actual_percent: number;
  overall_plan_percent: number;
  variance_percent: number;
  variance_days: number | null;
  variance_label: string;
  total_cost: number;
  expense_count: number;
  delivered_tons: number;
  actual_revenue: number;
  delivery_count: number;
}

/** Row of view public.v_expense_by_category */
export interface ExpenseByCategoryRow {
  plant_id: string;
  category: string;
  sub_plot_amount: number | null;
  overhead_amount: number | null;
  total_amount: number;
  expense_count: number;
}
