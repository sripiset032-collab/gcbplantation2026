import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PlantManager, type ManagedPlant } from "@/components/plants/plant-manager";

export const metadata: Metadata = { title: "จัดการ Plant & แปลงย่อย" };

export default async function PlantsPage() {
  const { profile } = await requireSession();
  if (profile.role === "staff") redirect("/dashboard");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plants")
    .select(
      "id, code, name, location, manager_name, sub_plots(id, plant_id, name, crop_type, area_rai, budget, target_tons, target_revenue, planting_date, harvest_status_note)",
    )
    .order("code")
    .order("name", { referencedTable: "sub_plots" });

  if (error) throw new Error(`โหลดข้อมูล Plant ไม่สำเร็จ: ${error.message}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">จัดการ Plant & แปลงย่อย</h1>
        <p className="mt-1 text-sm text-slate-500">
          เพิ่ม แก้ไข หรือลบ Plant และแปลงย่อย พร้อมงบประมาณ เป้าหมายตัน และเป้าหมายรายได้
        </p>
      </div>
      <PlantManager plants={(data ?? []) as ManagedPlant[]} role={profile.role} />
    </div>
  );
}
