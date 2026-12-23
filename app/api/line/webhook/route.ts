import { NextResponse } from "next/server";
import { lineGroupName, replyLine, verifyLineSignature } from "@/lib/line";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

interface LineEvent {
  type: string;
  replyToken?: string;
  source?: { type?: string; groupId?: string };
  message?: { type?: string; text?: string };
}

const text = (t: string) => ({ type: "text", text: t });

/** Normalises "GCB 123 456" / "gcb-123456" to "123456". */
function codeIn(message: string): string | null {
  const m = message.toUpperCase().replace(/[\s-]+/g, "").match(/^GCB(\d{6})$/);
  return m ? m[1] : null;
}

/**
 * LINE webhook. Links a LINE group to the app when someone in the group types the
 * one-time code shown on the Settings page (e.g. "GCB 123456"). The code makes sure
 * only a group chosen by the owner receives sales data.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyLineSignature(raw, request.headers.get("x-line-signature"))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let events: LineEvent[] = [];
  try {
    events = ((JSON.parse(raw) as { events?: LineEvent[] }).events ?? []).slice(0, 20);
  } catch {
    return NextResponse.json({ ok: true });
  }
  if (!events.length) return NextResponse.json({ ok: true }); // "Verify" button in LINE Developers

  const admin = createAdminClient();

  for (const ev of events) {
    const groupId = ev.source?.type === "group" ? ev.source.groupId : undefined;
    try {
      if (ev.type === "join" && groupId && ev.replyToken) {
        await replyLine(ev.replyToken, [
          text("สวัสดีค่ะ บอท GCB Plantation พร้อมแล้ว\nให้ผู้บริหารเปิดแอป → ตั้งค่า & ทดสอบอีเมล → กล่อง LINE → กด \"สร้างรหัสเชื่อมกลุ่ม\" แล้วพิมพ์รหัสนั้นในกลุ่มนี้ เช่น GCB 123456"),
        ]);
        continue;
      }

      if (ev.type === "leave" && groupId) {
        await admin
          .from("line_settings")
          .update({ group_id: null, group_name: null, linked_at: null, updated_at: new Date().toISOString() })
          .eq("id", 1)
          .eq("group_id", groupId);
        continue;
      }

      if (ev.type === "message" && ev.message?.type === "text" && ev.replyToken) {
        const code = codeIn(ev.message.text ?? "");
        if (!code) continue;
        if (!groupId) {
          await replyLine(ev.replyToken, [text("กรุณาพิมพ์รหัสนี้ในกลุ่ม LINE ที่ต้องการให้แจ้งเตือน (ไม่ใช่แชตส่วนตัว)")]);
          continue;
        }
        const { data: s } = await admin
          .from("line_settings")
          .select("link_code, link_code_expires_at")
          .eq("id", 1)
          .maybeSingle<{ link_code: string | null; link_code_expires_at: string | null }>();
        const valid =
          s?.link_code != null && String(s.link_code) === code && s.link_code_expires_at !== null && new Date(s.link_code_expires_at).getTime() > Date.now();
        if (!valid) {
          await replyLine(ev.replyToken, [text("รหัสไม่ถูกต้องหรือหมดอายุแล้ว กรุณาสร้างรหัสใหม่ในหน้าตั้งค่า")]);
          continue;
        }
        const name = await lineGroupName(groupId);
        await admin
          .from("line_settings")
          .update({
            group_id: groupId,
            group_name: name,
            linked_at: new Date().toISOString(),
            link_code: null,
            link_code_expires_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", 1);
        await replyLine(ev.replyToken, [
          text(`เชื่อมกลุ่ม${name ? ` "${name}"` : "นี้"} กับ GCB Plantation แล้ว ✅\nแผนงานรายวันจะแจ้งเข้ากลุ่มนี้ทุกเช้าประมาณ 7 โมง และทุกครั้งที่กดส่งแผนให้ทีม`),
        ]);
      }
    } catch {
      // Never fail the webhook; LINE retries/disables endpoints that error.
    }
  }

  return NextResponse.json({ ok: true });
}
