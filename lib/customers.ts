import type { SupabaseClient } from "@supabase/supabase-js";

/** ที่อยู่ของลูกค้า 1 สาขา (step 24) */
export interface CustomerBranch {
  no: number;
  /** เช่น "สาขา 1" หรือ "สำนักงานใหญ่" */
  name: string;
  address: string;
}

/** Reads customers.branches (falls back to the old single address as สาขา 1). */
export function parseBranches(raw: unknown, legacyAddress?: string | null): CustomerBranch[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: CustomerBranch[] = [];
  for (const [i, b] of list.entries()) {
    if (!b || typeof b !== "object") continue;
    const r = b as Record<string, unknown>;
    const address = typeof r.address === "string" ? r.address.trim() : "";
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim() : `สาขา ${i + 1}`;
    if (!address && !name) continue;
    out.push({ no: Number(r.no) || i + 1, name, address });
  }
  if (!out.length && legacyAddress?.trim()) out.push({ no: 1, name: "สาขา 1", address: legacyAddress.trim() });
  return out;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  tax_id: string | null;
  payment_terms_days: number | null;
  notes: string | null;
  branches: CustomerBranch[];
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
    branches: parseBranches(c.branches, c.address),
  }));
}
