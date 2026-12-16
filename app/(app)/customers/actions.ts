"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { parseBranches, type Customer, type CustomerBranch } from "@/lib/customers";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { canRecordMoney, isPM } from "@/lib/roles";

const NO_PERMISSION_CUSTOMER = "บทบาทนี้เพิ่มหรือแก้ไขลูกค้าไม่ได้";

export interface CustomerInput {
  id?: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  tax_id: string;
  payment_terms_days: string;
  notes: string;
  /** step 24: ที่อยู่หลายสาขา */
  branches: CustomerBranch[];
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
  if (!canRecordMoney(profile.role)) return { ok: false, error: NO_PERMISSION_CUSTOMER };
  if (input.id && !isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่แก้ไขข้อมูลลูกค้าได้" };

  const branches = (input.branches ?? [])
    .map((b, i) => ({ no: i + 1, name: b.name.trim().replace(/\s+/g, " ") || `สาขา ${i + 1}`, address: b.address.trim() }))
    .filter((b) => b.address);
  if (branches.length > 30) return { ok: false, error: "ใส่ที่อยู่ได้ไม่เกิน 30 สาขา" };
  if (new Set(branches.map((b) => b.name)).size !== branches.length) return { ok: false, error: "ชื่อสาขาซ้ำกัน" };

  const row = {
    code: code || null,
    name,
    phone: blank(input.phone),
    // ช่องที่อยู่เดิม = ที่อยู่สาขาแรก (ใช้กับข้อมูลเก่า)
    address: branches[0]?.address ?? null,
    tax_id: blank(input.tax_id),
    payment_terms_days: terms,
    notes: blank(input.notes),
  };

  const supabase = await createClient();
  const write = (r: Record<string, unknown>) =>
    input.id
      ? supabase.from("customers").update(input.id && !code ? { ...r, code: undefined } : r).eq("id", input.id).select("*")
      : supabase.from("customers").insert(r).select("*");
  let { data, error } = await write({ ...row, branches });
  if (error && (error.code === "PGRST204" || error.code === "42703")) {
    // SQL ขั้นที่ 24 ยังไม่ได้รัน: บันทึกได้แค่ที่อยู่เดียว
    if (branches.length > 1) return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 24 (step24.sql) ใน Supabase จึงใส่ได้แค่ 1 ที่อยู่" };
    ({ data, error } = await write(row));
  }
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
      branches: parseBranches(c.branches, c.address),
    },
  };
}

export async function deleteCustomer(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ลบลูกค้าได้" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: customerError(error, "") };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath("/customers");
  return { ok: true };
}
