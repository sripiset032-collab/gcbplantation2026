import type { SupabaseClient } from "@supabase/supabase-js";

/** ผู้ลงนามอิเล็กทรอนิกส์ในใบส่งสินค้า (step 24) */
export interface DnSigner {
  id: string;
  /** ชื่อบัญชีที่ใช้เลือก เช่น "Phongsakorn Boonprathum" หรืออีเมล */
  account: string;
  /** ชื่อที่พิมพ์ใต้ลายเซ็น (ในวงเล็บ) */
  nameTh: string;
  position: string | null;
  signatureUrl: string | null;
  sortOrder: number;
  active: boolean;
}

/** Empty list (managed=false) until the step-24 SQL has been run. */
export async function loadDnSigners(supabase: SupabaseClient): Promise<{ signers: DnSigner[]; managed: boolean }> {
  const { data, error } = await supabase.from("dn_signers").select("*").order("sort_order").order("created_at");
  if (error || !data) return { signers: [], managed: false };
  return {
    managed: true,
    signers: data.map((r) => ({
      id: String(r.id),
      account: String(r.account ?? ""),
      nameTh: String(r.name_th ?? ""),
      position: r.position ?? null,
      signatureUrl: r.signature_url ?? null,
      sortOrder: Number(r.sort_order) || 0,
      active: r.active !== false,
    })),
  };
}

/** Name drawn as a handwritten signature when no signature image was uploaded: "นาย พงศกร บุญประทุม" -> "พงศกร บุญประทุม" */
export function signatureText(s: Pick<DnSigner, "nameTh" | "account">): string {
  const th = s.nameTh.replace(/^(นาย|นางสาว|นาง|น\.ส\.)\s*/, "").trim();
  return th || s.account;
}
