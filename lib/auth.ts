import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, assigned_plant_id")
    .eq("id", user.id)
    .single<Profile>();

  if (error || !profile) {
    throw new Error(
      "ไม่พบข้อมูลโปรไฟล์ของผู้ใช้นี้ กรุณาตรวจสอบว่าได้รันไฟล์ supabase/schema.sql แล้ว",
    );
  }

  return { userId: user.id, email: user.email ?? "", profile };
});

export function canSeeProfit(profile: Profile): boolean {
  return profile.role === "owner";
}

export function canExport(profile: Profile): boolean {
  return profile.role === "owner" || profile.role === "admin";
}
