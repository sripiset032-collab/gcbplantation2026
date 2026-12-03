import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";

/**
 * Server-only Supabase client with the service-role / secret key.
 * Bypasses RLS — only import from Server Actions or server components that
 * have already checked the caller is an owner.
 */
export function createAdminClient() {
  const { url } = supabaseEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export type ServiceKeyStatus = "ok" | "missing" | "public_key";

/** Detects a missing key, or the public anon/publishable key pasted by mistake. */
export function serviceKeyStatus(): ServiceKeyStatus {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) return "missing";
  if (key.startsWith("sb_publishable_") || key === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return "public_key";
  return "ok";
}
