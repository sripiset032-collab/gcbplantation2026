import { NextResponse } from "next/server";
import { notifyNewDelivery } from "@/lib/delivery-email";
import { notifyDeliveryLine } from "@/lib/delivery-line";
import { appBaseUrl } from "@/lib/email";
import { serviceKeyStatus } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * POST { id } — emails admin and posts to the linked LINE group about a newly saved delivery
 * (each once per delivery).
 * Called by the app right after saving; the delivery is already stored, so any
 * failure here is reported as a warning only.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!id) return NextResponse.json({ ok: false, error: "รหัสรายการไม่ถูกต้อง" }, { status: 400 });

  // The caller must be able to see this delivery under their own permissions.
  const { data: visible } = await supabase.from("deliveries").select("id").eq("id", id).maybeSingle();
  if (!visible) return NextResponse.json({ ok: false, error: "ไม่พบรายการส่งมอบ" }, { status: 404 });

  if (serviceKeyStatus() !== "ok")
    return NextResponse.json({ ok: false, error: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel จึงส่งอีเมลแจ้งไม่ได้" });

  const baseUrl = await appBaseUrl();
  const [email, line] = await Promise.all([
    notifyNewDelivery(id, baseUrl).catch(() => ({ ok: false as const, error: "ส่งอีเมลแจ้งไม่สำเร็จ" })),
    notifyDeliveryLine(id, baseUrl).catch(() => ({ ok: false as const, error: "ส่ง LINE ไม่สำเร็จ" })),
  ]);
  return NextResponse.json({ ...email, line });
}
