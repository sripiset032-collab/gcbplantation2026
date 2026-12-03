import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Plant } from "@/lib/types";

/** All plants, ordered by code. Cached per request. */
export const getPlants = cache(async (): Promise<Plant[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plants")
    .select("id, code, name, location, manager_name")
    .order("code");
  if (error) throw new Error(`โหลดรายการ Plant ไม่สำเร็จ: ${error.message}`);
  return data ?? [];
});

/** Resolves the `?plant=<code>` search param to a plant (null = all plants). */
export function resolvePlant(plants: Plant[], code: string | string[] | undefined): Plant | null {
  const value = Array.isArray(code) ? code[0] : code;
  if (!value) return null;
  return plants.find((p) => p.code === value) ?? null;
}
