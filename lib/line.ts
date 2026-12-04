import { createHmac, timingSafeEqual } from "crypto";

/**
 * LINE Messaging API (https://developers.line.biz/en/reference/messaging-api/) via plain fetch.
 * LINE_CHANNEL_ACCESS_TOKEN and LINE_CHANNEL_SECRET are server-only secrets.
 */
const LINE_API = (process.env.LINE_API_URL || "https://api.line.me").replace(/\/+$/, "");

export type LineResult = { ok: true } | { ok: false; error: string };

// LINE message objects are plain JSON; keep the type loose.
export type LineMessage = Record<string, unknown>;

export interface LineConfig {
  hasToken: boolean;
  hasSecret: boolean;
}

export function lineConfig(): LineConfig {
  return {
    hasToken: Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim()),
    hasSecret: Boolean(process.env.LINE_CHANNEL_SECRET?.trim()),
  };
}

/** Checks the X-Line-Signature header against the raw request body. */
export function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET?.trim();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function thaiLineError(status: number, message: string): string {
  if (status === 401) return "LINE_CHANNEL_ACCESS_TOKEN ไม่ถูกต้องหรือหมดอายุ กรุณาออก token ใหม่ใน LINE Developers แล้วแก้ใน Vercel";
  if (status === 429) return "ส่ง LINE เกินโควตาของเดือนนี้แล้ว (แพ็กเกจฟรีส่งได้จำกัด) ดูยอดได้ใน LINE Official Account Manager";
  if (status === 400 && /to/i.test(message)) return "ส่งเข้ากลุ่มไม่ได้ บอทอาจถูกนำออกจากกลุ่มแล้ว กรุณาเชิญบอทเข้ากลุ่มและเชื่อมกลุ่มใหม่";
  if (status === 403) return "บัญชี LINE นี้ยังไม่ได้รับสิทธิ์ส่งข้อความ ตรวจว่าเปิดใช้ Messaging API แล้ว";
  return `LINE ตอบกลับข้อผิดพลาด (${status}) ${message}`.trim();
}

async function call(path: string, init: RequestInit): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (!token) return { ok: false, error: "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน Vercel" };
  try {
    const res = await fetch(`${LINE_API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      cache: "no-store",
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const message = (data as { message?: string } | null)?.message ?? "";
      return { ok: false, error: thaiLineError(res.status, message) };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: "เชื่อมต่อ LINE ไม่ได้ กรุณาลองใหม่" };
  }
}

/** Push messages to a user/group id (counts toward the monthly message quota). */
export async function pushLine(to: string, messages: LineMessage[]): Promise<LineResult> {
  const r = await call("/v2/bot/message/push", { method: "POST", body: JSON.stringify({ to, messages }) });
  return r.ok ? { ok: true } : r;
}

/** Reply to a webhook event (free, uses the event's reply token). */
export async function replyLine(replyToken: string, messages: LineMessage[]): Promise<LineResult> {
  const r = await call("/v2/bot/message/reply", { method: "POST", body: JSON.stringify({ replyToken, messages }) });
  return r.ok ? { ok: true } : r;
}

/** Group display name, or null if it cannot be read. */
export async function lineGroupName(groupId: string): Promise<string | null> {
  const r = await call(`/v2/bot/group/${encodeURIComponent(groupId)}/summary`, { method: "GET" });
  if (!r.ok) return null;
  return ((r.data as { groupName?: string } | null)?.groupName ?? "").trim() || null;
}

/** A Flex "key: value" row. */
export function flexRow(label: string, value: string, opts: { big?: boolean; color?: string } = {}): LineMessage {
  return {
    type: "box",
    layout: "baseline",
    spacing: "md",
    contents: [
      { type: "text", text: label, size: "sm", color: "#64748b", flex: 3 },
      {
        type: "text",
        text: value || "-",
        size: opts.big ? "lg" : "sm",
        weight: opts.big ? "bold" : "regular",
        color: opts.color ?? "#0f172a",
        flex: 7,
        wrap: true,
      },
    ],
  };
}
