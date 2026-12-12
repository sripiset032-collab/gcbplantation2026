import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadExpenses } from "@/lib/expenses";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { ExpensesView } from "@/components/expenses/expenses-view";
import { FuelDrawPanel } from "@/components/fuel/fuel-draw-panel";
import { loadDrawOptions } from "@/lib/fuel-draws";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "ค่าใช้จ่าย (Expense Management)" };

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const supabase = await createClient();
  const [data, drawOptions] = await Promise.all([
    loadExpenses({ plants, selectedPlant, profile: session.profile }),
    // step 30b: เบิกน้ำมันจากแกลลอน (เฉพาะ Plant ที่ผู้ใช้บันทึกได้)
    getPlantsForDraw(),
  ]);

  async function getPlantsForDraw() {
    const writable =
      session.profile.role === "staff" && session.profile.assigned_plant_id
        ? plants.filter((p) => p.id === session.profile.assigned_plant_id)
        : plants;
    return loadDrawOptions(supabase, { plants: writable.map((p) => ({ id: p.id, name: p.name })), today: todayInBangkok() });
  }

  return (
    <ExpensesView
      data={data}
      scopeName={selectedPlant ? selectedPlant.name : "ทุก Plant (ภาพรวมทั้งหมด)"}
      role={session.profile.role}
      userId={session.userId}
      plants={plants.map((p) => ({ code: p.code, name: p.name }))}
      plantCode={selectedPlant?.code ?? ""}
      extraAction={<FuelDrawPanel options={drawOptions} userId={session.userId} canManage={session.profile.role !== "staff"} />}
    />
  );
}
