import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import type { Role } from "@/lib/types";

export interface PersonOption {
  id: string;
  name: string;
  role: Role;
  plantId: string | null;
  email: string;
}

/** Everyone a task can be assigned to, with login email when the service key is set. */
export async function loadPeopleOptions(supabase: SupabaseClient): Promise<PersonOption[]> {
  const { data } = await supabase.from("profiles").select("id, full_name, role, assigned_plant_id");
  const emails = new Map<string, string>();
  if (serviceKeyStatus() === "ok") {
    try {
      const { data: u } = await createAdminClient().auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const x of u?.users ?? []) emails.set(x.id, x.email ?? "");
    } catch {
      // email stays empty
    }
  }
  return ((data ?? []) as { id: string; full_name: string; role: Role; assigned_plant_id: string | null }[])
    .map((p) => ({ id: p.id, name: p.full_name || emails.get(p.id) || "ผู้ใช้", role: p.role, plantId: p.assigned_plant_id, email: emails.get(p.id) ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
}
