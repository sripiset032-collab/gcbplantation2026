"use server";

import { randomInt } from "crypto";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { deliveryLineMessage, loadLineLink } from "@/lib/delivery-line";
import { appBaseUrl } from "@/lib/email";
import { NO_PERMISSION, type ActionResult } from "@/lib/errors";
import { lineConfig, pushLine } from "@/lib/line";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { sendTaskDigest } from "@/lib/task-line";
import { isPM } from "@/lib/roles";

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 13 (step13-line.sql) ใน Supabase";
const NO_SERVICE_KEY = "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel";
const CODE_MINUTES = 30;

export type LinkCodeResult = { ok: true; code: string; expiresAt: string } | { ok: false; error: string };

export async function createLineLinkCode(): Promise<LinkCodeResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่เชื่อมกลุ่ม LINE ได้" };
  if (serviceKeyStatus() !== "ok") return { ok: false, error: NO_SERVICE_KEY };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = new Date(Date.now() + CODE_MINUTES * 60_000).toISOString();
  const { data, error } = await createAdminClient()
    .from("line_settings")
    .update({ link_code: code, link_code_expires_at: expiresAt, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .select("id");
  if (error || !data?.length) return { ok: false, error: NOT_READY };
  return { ok: true, code, expiresAt };
}

export async function unlinkLineGroup(): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ยกเลิกการเชื่อมกลุ่มได้" };
  if (serviceKeyStatus() !== "ok") return { ok: false, error: NO_SERVICE_KEY };
  const { error } = await createAdminClient()
    .from("line_settings")
    .update({ group_id: null, group_name: null, linked_at: null, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { ok: false, error: NOT_READY };
  revalidatePath("/settings");
  return { ok: true };
}

export async function sendLineTest(): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };
  if (serviceKeyStatus() !== "ok") return { ok: false, error: NO_SERVICE_KEY };
  if (!lineConfig().hasToken) return { ok: false, error: "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน Vercel" };

  const link = await loadLineLink();
  if (!link.ready) return { ok: false, error: NOT_READY };
  if (!link.groupId) return { ok: false, error: "ยังไม่ได้เชื่อมกลุ่ม LINE" };

  const baseUrl = await appBaseUrl();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  const sample = deliveryLineMessage({
    dnNumber: "ตัวอย่าง (ทดสอบ)",
    customerName: "ลูกค้าตัวอย่าง",
    customerCode: null,
    phone: "081-234-5678",
    product: "หญ้าสดสับ",
    weightTons: 12.5,
    pricePerTon: 1000,
    totalAmount: 12500,
    deliveryDate: today,
    origin: "ห้วยแร่ · A1-1",
    createdBy: profile.full_name || "",
    dnUrl: baseUrl.startsWith("https://") ? `${baseUrl}/deliveries` : null,
  });
  return pushLine(link.groupId, [{ type: "text", text: "🔔 ทดสอบการแจ้งเตือนจาก GCB Plantation" }, sample]);
}

/** Owner: turn the daily task summary (07:00) on or off. */
export async function setTaskReminders(on: boolean): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่เปิด/ปิดสรุปงานประจำวันได้" };
  if (serviceKeyStatus() !== "ok") return { ok: false, error: NO_SERVICE_KEY };
  const { data, error } = await createAdminClient()
    .from("line_settings")
    .update({ task_reminders: on, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 17 (step17-crop-tasks.sql) ใน Supabase" };
  revalidatePath("/settings");
  return { ok: true };
}

/** Owner/Admin: send today's task summary to the group now. */
export async function sendTaskDigestNow(): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };
  if (serviceKeyStatus() !== "ok") return { ok: false, error: NO_SERVICE_KEY };
  const r = await sendTaskDigest(await appBaseUrl(), { force: true });
  return r.ok ? { ok: true } : r;
}
