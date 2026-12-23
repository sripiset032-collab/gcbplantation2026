"use server";

import { randomInt } from "crypto";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { dayPlanLineMessage } from "@/lib/day-plan-line";
import { loadLineLink } from "@/lib/delivery-line";
import { appBaseUrl } from "@/lib/email";
import { NO_PERMISSION, type ActionResult } from "@/lib/errors";
import { todayInBangkok } from "@/lib/format";
import { lineConfig, pushLine } from "@/lib/line";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { sendTaskDigest } from "@/lib/task-line";
import { isPM } from "@/lib/roles";

const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 61 (step61-line-day-plan.sql) ใน Supabase";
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

  const today = todayInBangkok();
  const sample = dayPlanLineMessage({
    date: today,
    today,
    rows: [{ icon: "✂️", name: "ตัดหญ้า (ตัวอย่าง)", where: "ห้วยแร่ · A1-3", target: "25 ตัน", who: `${profile.full_name || "ผู้รับผิดชอบ"} และทีม`, note: "", late: false }],
    unassigned: 0,
    note: "ข้อความทดสอบ ยังไม่ใช่แผนงานจริง",
    baseUrl: await appBaseUrl(),
  });
  return pushLine(link.groupId, [{ type: "text", text: "🔔 ทดสอบการแจ้งเตือนจาก GCB Plantation" }, sample]);
}

/** Step 61: PM chooses what else goes to the group. Off by default: sales carry customer phone numbers and prices. */
export async function setLineNotify(kind: "sales" | "reports", on: boolean): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: NO_PERMISSION };
  if (serviceKeyStatus() !== "ok") return { ok: false, error: NO_SERVICE_KEY };
  const { data, error } = await createAdminClient()
    .from("line_settings")
    .update({ [kind === "sales" ? "notify_sales" : "notify_reports"]: Boolean(on), updated_at: new Date().toISOString() })
    .eq("id", 1)
    .select("id");
  if (error || !data?.length) return { ok: false, error: NOT_READY };
  revalidatePath("/settings");
  return { ok: true };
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
  if (error || !data?.length) return { ok: false, error: "ยังไม่ได้รัน SQL ขั้นที่ 61 (step61-line-day-plan.sql) ใน Supabase" };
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
