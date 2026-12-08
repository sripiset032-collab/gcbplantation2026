import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { USER_EMAIL_HEADER, USER_ID_HEADER } from "@/lib/supabase/session-headers";
import type { Profile } from "@/lib/types";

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
  return profile.role === "owner";
}

export function canExport(profile: Profile): boolean {
  return profile.role === "owner" || profile.role === "admin";
}
