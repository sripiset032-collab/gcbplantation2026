import { NextResponse } from "next/server";
import { notifyNewDelivery } from "@/lib/delivery-email";
import { appBaseUrl } from "@/lib/email";
import { serviceKeyStatus } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * POST { id } — emails admin about a newly saved delivery (once per delivery).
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

  try {
    const result = await notifyNewDelivery(id, await appBaseUrl());
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false, error: "ส่งอีเมลแจ้งไม่สำเร็จ" });
  }
}
