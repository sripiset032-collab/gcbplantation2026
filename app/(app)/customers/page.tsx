import type { Metadata } from "next";
import { CustomerManager, type CustomerRow } from "@/components/customers/customer-manager";
import { requireSeeAll } from "@/lib/auth";
import { loadCustomers } from "@/lib/customers";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "จัดการลูกค้า" };

export default async function CustomersPage() {
  const { profile } = await requireSeeAll();

  const supabase = await createClient();
  const [customers, deliveryRes, check] = await Promise.all([
    loadCustomers(supabase),
    supabase.from("deliveries").select("*").limit(20000),
    supabase.from("customers").select("id").limit(1),
  ]);
  const stats = new Map<string, { trips: number; tons: number; amount: number; last: string }>();
  for (const d of (deliveryRes.data ?? []) as { customer_id?: string | null; net_weight_tons: number | string; total_amount: number | string; delivery_date: string }[]) {
    if (!d.customer_id) continue;
    const s = stats.get(d.customer_id) ?? { trips: 0, tons: 0, amount: 0, last: "" };
    s.trips += 1;
    s.tons += Number(d.net_weight_tons) || 0;
    s.amount += Number(d.total_amount) || 0;
    const date = String(d.delivery_date).slice(0, 10);
    if (date > s.last) s.last = date;
    stats.set(d.customer_id, s);
  }

  const rows: CustomerRow[] = customers.map((c) => ({ ...c, stats: stats.get(c.id) ?? null }));
  return <CustomerManager customers={rows} canDelete={profile.role === "owner"}
      canAdd={profile.role === "owner" || profile.role === "staff"}
      canEdit={profile.role === "owner"} ready={!check.error} />;
}
