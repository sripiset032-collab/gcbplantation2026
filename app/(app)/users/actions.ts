"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { thaiDbError, type ActionResult } from "@/lib/errors";
import type { Role } from "@/lib/types";
import { ROLES } from "@/lib/roles";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

export interface NewUserInput {
  email: string;
  full_name: string;
  password: string;
  role: Role;
  assigned_plant_id: string | null;
}

export interface UserProfileInput {
  id: string;
  full_name: string;
  role: Role;
  assigned_plant_id: string | null;
}

async function requireOwner() {
  const session = await requireSession();
  if (session.profile.role !== "owner") throw new Error("เฉพาะ Project manager เท่านั้นที่จัดการผู้ใช้และกำหนดบทบาทได้");
  return session;
}

function authError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("already") && (m.includes("registered") || m.includes("exists"))) return "อีเมลนี้มีบัญชีในระบบแล้ว";
  if (m.includes("password")) return "รหัสผ่านไม่ผ่านเงื่อนไขของ Supabase กรุณาใช้อย่างน้อย 8 ตัวอักษร ผสมตัวอักษรและตัวเลข";
  if (m.includes("invalid api key") || m.includes("jwt") || m.includes("unauthorized") || m.includes("not allowed"))
    return "คีย์ SUPABASE_SERVICE_ROLE_KEY ใน Vercel ไม่ถูกต้อง กรุณาตรวจสอบว่าใช้ Secret key ของโปรเจกต์ Supabase นี้";
  return message;
}

function cleanPlant(role: Role, plantId: string | null) {
  return (role === "staff" || role === "admin") && plantId ? plantId : null;
}

export async function createUser(input: NewUserInput): Promise<ActionResult> {
  try {
    await requireOwner();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const email = input.email.trim().toLowerCase();
  const fullName = input.full_name.trim();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "รูปแบบอีเมลไม่ถูกต้อง" };
  if (!fullName) return { ok: false, error: "กรุณากรอกชื่อ-นามสกุล" };
  if (input.password.length < MIN_PASSWORD) return { ok: false, error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร` };
  if (!ROLES.includes(input.role)) return { ok: false, error: "กรุณาเลือกบทบาท" };

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) return { ok: false, error: authError(error?.message ?? "สร้างผู้ใช้ไม่สำเร็จ") };

  const { error: profileError } = await admin
    .from("profiles")
    .upsert({
      id: data.user.id,
      full_name: fullName,
      role: input.role,
      assigned_plant_id: cleanPlant(input.role, input.assigned_plant_id),
    });
  if (profileError) return { ok: false, error: `สร้างบัญชีแล้ว แต่ตั้งค่าบทบาทไม่สำเร็จ: ${profileError.message}` };

  revalidatePath("/users");
  return { ok: true };
}

export async function updateUserProfile(input: UserProfileInput): Promise<ActionResult> {
  let session;
  try {
    session = await requireOwner();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!ROLES.includes(input.role)) return { ok: false, error: "กรุณาเลือกบทบาท" };
  if (input.id === session.userId && input.role !== "owner") {
    return { ok: false, error: "เปลี่ยนบทบาทของตัวเองไม่ได้ เพื่อป้องกันไม่ให้ระบบไม่มี Project manager" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name: input.full_name.trim(),
      role: input.role,
      assigned_plant_id: cleanPlant(input.role, input.assigned_plant_id),
    })
    .eq("id", input.id)
    .select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: "ไม่พบผู้ใช้นี้" };

  revalidatePath("/users");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function resetUserPassword(id: string, password: string): Promise<ActionResult> {
  try {
    await requireOwner();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (password.length < MIN_PASSWORD) return { ok: false, error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร` };

  try {
    const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
    if (error) return { ok: false, error: authError(error.message) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  return { ok: true };
}

export async function deleteUser(id: string): Promise<ActionResult> {
  let session;
  try {
    session = await requireOwner();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (id === session.userId) return { ok: false, error: "ลบบัญชีของตัวเองไม่ได้" };

  try {
    const { error } = await createAdminClient().auth.admin.deleteUser(id);
    if (error) return { ok: false, error: authError(error.message) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  revalidatePath("/users");
  return { ok: true };
}
