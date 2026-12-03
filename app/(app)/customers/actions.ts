"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import type { Customer } from "@/lib/customers";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export interface CustomerInput {
  id?: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  tax_id: string;
  payment_terms_days: string;
  notes: string;
}

export type SaveCustomerResult = { ok: true; customer: Customer } | { ok: false; error: string };

const blank = (v: string) => v.trim() || null;

function customerError(error: { code?: string; message: string }, name: string): string {
  if (error.code === "23505") return error.message.includes("code") ? "รหัสลูกค้านี้ถูกใช้แล้ว" : `มีลูกค้าชื่อ "${name}" อยู่แล้ว`;
  if (error.code === "23503") return "ลบไม่ได้ เพราะลูกค้านี้มีรายการส่งมอบแล้ว";
  if (error.code === "42P01" || error.message.includes("customers")) return "ยังไม่ได้รันไฟล์ SQL ขั้นที่ 9 ใน Supabase";
  return thaiDbError(error);
}

export async function saveCustomer(input: CustomerInput): Promise<SaveCustomerResult> {
  const { profile } = await requireSession();
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "กรุณากรอกชื่อลูกค้า" };
  const code = input.code.trim().toUpperCase();
  if (code && !/^[A-Z0-9-]{1,12}$/.test(code)) return { ok: false, error: "รหัสลูกค้าใช้ได้เฉพาะ A-Z 0-9 และ - (ไม่เกิน 12 ตัว)" };
  const termsText = input.payment_terms_days.trim();
  const terms = termsText === "" ? null : Number(termsText);
  if (terms !== null && (!Number.isInteger(terms) || terms < 0 || terms > 365)) return { ok: false, error: "เครดิต (วัน) ต้องเป็นตัวเลข 0–365" };

  // Staff may add a new customer while recording a delivery, but only admin/owner edit existing ones.
  if (input.id && profile.role === "staff") return { ok: false, error: "เฉพาะฝ่ายบัญชีหรือผู้บริหารเท่านั้นที่แก้ไขข้อมูลลูกค้าได้" };

  const row = {
    code: code || null,
    name,
    phone: blank(input.phone),
    address: blank(input.address),
    tax_id: blank(input.tax_id),
    payment_terms_days: terms,
    notes: blank(input.notes),
  };

  const supabase = await createClient();
  const query = input.id
    ? supabase.from("customers").update(input.id && !code ? { ...row, code: undefined } : row).eq("id", input.id).select("*")
    : supabase.from("customers").insert(row).select("*");
  const { data, error } = await query;
  if (error) return { ok: false, error: customerError(error, name) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  revalidatePath("/customers");
  revalidatePath("/deliveries");
  const c = data[0];
  return {
    ok: true,
    customer: {
      id: c.id,
      code: c.code,
      name: c.name,
      phone: c.phone ?? null,
      address: c.address ?? null,
      tax_id: c.tax_id ?? null,
      payment_terms_days: c.payment_terms_days ?? null,
      notes: c.notes ?? null,
    },
  };
}

export async function deleteCustomer(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะผู้บริหารเท่านั้นที่ลบลูกค้าได้" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: customerError(error, "") };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath("/customers");
  return { ok: true };
}
