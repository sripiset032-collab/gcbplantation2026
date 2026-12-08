import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { appBaseUrl } from "@/lib/email";
import { serviceKeyStatus } from "@/lib/supabase/admin";
import { sendTaskDigest } from "@/lib/task-line";

export const dynamic = "force-dynamic";

/** Vercel Cron (vercel.json) calls this every morning with `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const got = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (serviceKeyStatus() !== "ok") return NextResponse.json({ ok: false, error: "no service key" }, { status: 500 });

  const result = await sendTaskDigest(await appBaseUrl());
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
