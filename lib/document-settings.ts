import type { SupabaseClient } from "@supabase/supabase-js";

/** Company header + bank account printed on the delivery note (table public.document_settings). */
export interface DocumentSettings {
  company_name_th: string;
  company_name_en: string;
  bank_name: string;
  bank_branch: string;
  bank_account_no: string;
  bank_account_name: string;
  payment_terms_days: number;
}

export const DEFAULT_DOCUMENT_SETTINGS: DocumentSettings = {
  company_name_th: "GCB Plantation",
  company_name_en: "",
  bank_name: "",
  bank_branch: "",
  bank_account_no: "",
  bank_account_name: "",
  payment_terms_days: 1,
};

/** Falls back to defaults if the step-9 SQL has not been run yet. */
export async function loadDocumentSettings(supabase: SupabaseClient): Promise<DocumentSettings> {
  const { data, error } = await supabase.from("document_settings").select("*").eq("id", 1).maybeSingle();
  if (error || !data) return DEFAULT_DOCUMENT_SETTINGS;
  return {
    company_name_th: data.company_name_th ?? "",
    company_name_en: data.company_name_en ?? "",
    bank_name: data.bank_name ?? "",
    bank_branch: data.bank_branch ?? "",
    bank_account_no: data.bank_account_no ?? "",
    bank_account_name: data.bank_account_name ?? "",
    payment_terms_days: Number(data.payment_terms_days ?? 1),
  };
}

/** "027-3-03409-0" -> "xxx-x-x3409-x" (keeps 4 digits before the last one, like bank slips). */
export function maskAccount(no: string): string {
  const digits = no.replace(/\D/g, "").length;
  let i = 0;
  return no.replace(/\d/g, (d) => {
    const pos = i++;
    return pos >= digits - 5 && pos < digits - 1 ? d : "x";
  });
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
