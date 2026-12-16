import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { USER_EMAIL_HEADER, USER_ID_HEADER } from "@/lib/supabase/session-headers";
import type { Profile } from "@/lib/types";
import { canSeeAll, canSeeNetProfit, canSeeSales, homeOf, isPM } from "@/lib/roles";

export interface Session {
  userId: string;
  email: string;
  profile: Profile;
}

/**
 * Returns the logged-in user with their profile/role, or redirects to /login.
 * Cached per request so layouts and pages share one lookup.
 */
export const requireSession = cache(async (): Promise<Session> => {
  const supabase = await createClient();

  // The middleware has already verified the session for this request and passes the user on.
  const h = await headers();
  let userId = h.get(USER_ID_HEADER);
  let email = decodeURIComponent(h.get(USER_EMAIL_HEADER) ?? "");

  if (!userId) {
    // Fallback (e.g. a route the middleware skipped): verify with Supabase directly.
    const { data } = await supabase.auth.getClaims();
    userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
    email = typeof data?.claims?.email === "string" ? data.claims.email : "";
  }

  if (!userId) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, assigned_plant_id")
    .eq("id", userId)
    .single<Profile>();

  if (error || !profile) {
    throw new Error(
      "ไม่พบข้อมูลโปรไฟล์ของผู้ใช้นี้ กรุณาตรวจสอบว่าได้รันไฟล์ supabase/schema.sql แล้ว",
    );
  }

  return { userId, email, profile };
});

export function canSeeProfit(profile: Profile): boolean {
  return canSeeNetProfit(profile.role);
}

export function canExport(profile: Profile): boolean {
  return isPM(profile.role) || profile.role === "executive";
}

/**
 * Step 43: หน้าที่ Admin / ฝ่ายบัญชี ไม่มีสิทธิ์เห็น (ภาพรวม ค่าใช้จ่าย ฯลฯ) → พาไปหน้าแรกของบทบาทนั้น
 */
export async function requireSeeAll(): Promise<Session> {
  const session = await requireSession();
  if (!canSeeAll(session.profile.role)) redirect(homeOf(session.profile.role));
  return session;
}

/** หน้าส่งมอบ & PO / ใบส่งสินค้า: ทุกบทบาทยกเว้น Admin */
export async function requireSeeSales(): Promise<Session> {
  const session = await requireSession();
  if (!canSeeSales(session.profile.role)) redirect(homeOf(session.profile.role));
  return session;
}

/** หน้าบันทึกงาน (กิจกรรม ปฏิทิน แผนที่): ฝ่ายบัญชีเข้าไม่ได้ */
export async function requireWorkPages(): Promise<Session> {
  const session = await requireSession();
  if (session.profile.role === "accounting") redirect(homeOf(session.profile.role));
  return session;
}
