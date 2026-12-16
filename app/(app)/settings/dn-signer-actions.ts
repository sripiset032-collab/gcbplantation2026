"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { isPM } from "@/lib/roles";

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 24 (step24.sql) ใน Supabase";

export interface DnSignerInput {
  id?: string;
  account: string;
  name_th: string;
  position: string;
  signature_url: string | null;
  active: boolean;
}

function signerError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "มีผู้ลงนามบัญชีนี้อยู่แล้ว";
  if (error.code === "42P01" || error.code === "PGRST205") return NOT_READY;
  return thaiDbError(error);
}

/** Owner/admin add or edit a delivery-note signer (step 24) */
export async function saveDnSigner(input: DnSignerInput): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };
  const account = input.account.replace(/\s+/g, " ").trim();
  const nameTh = input.name_th.replace(/\s+/g, " ").trim();
  if (!account) return { ok: false, error: "กรุณากรอกชื่อบัญชี" };
  if (!nameTh) return { ok: false, error: "กรุณากรอกชื่อที่จะพิมพ์ใต้ลายเซ็น" };
  if (account.length > 80 || nameTh.length > 80) return { ok: false, error: "ชื่อยาวเกินไป" };
  if (input.signature_url && !/^https:\/\//.test(input.signature_url)) return { ok: false, error: "ลิงก์รูปลายเซ็นไม่ถูกต้อง" };

  const row = { account, name_th: nameTh, position: input.position.trim() || null, signature_url: input.signature_url || null, active: input.active };
  const supabase = await createClient();
  if (input.id) {
    const { data, error } = await supabase.from("dn_signers").update(row).eq("id", input.id).select("id");
    if (error) return { ok: false, error: signerError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { data: last } = await supabase.from("dn_signers").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle<{ sort_order: number }>();
    const { error } = await supabase.from("dn_signers").insert({ ...row, sort_order: (last?.sort_order ?? 0) + 1 });
    if (error) return { ok: false, error: signerError(error) };
  }
  revalidatePath("/settings");
  return { ok: true };
}
