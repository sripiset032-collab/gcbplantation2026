import type { SupabaseClient } from "@supabase/supabase-js";

export interface Customer {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  tax_id: string | null;
  payment_terms_days: number | null;
  notes: string | null;
}

/** All customers ordered by code. Empty list if the step-9 SQL has not been run yet. */
export async function loadCustomers(supabase: SupabaseClient): Promise<Customer[]> {
  const { data, error } = await supabase.from("customers").select("*").order("code");
  if (error || !data) return [];
  return data.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    phone: c.phone ?? null,
    address: c.address ?? null,
    tax_id: c.tax_id ?? null,
    payment_terms_days: c.payment_terms_days === null || c.payment_terms_days === undefined ? null : Number(c.payment_terms_days),
    notes: c.notes ?? null,
  }));
}
