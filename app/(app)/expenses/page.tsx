import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadExpenses } from "@/lib/expenses";
import { getPlants, resolvePlant } from "@/lib/plants";
import { ExpensesView } from "@/components/expenses/expenses-view";

export const metadata: Metadata = { title: "บันทึกค่าใช้จ่าย" };

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[] }>;
}) {
  const [{ plant: plantParam }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const selectedPlant = resolvePlant(plants, plantParam);
  const data = await loadExpenses({ plants, selectedPlant, profile: session.profile });

  return (
    <ExpensesView
      data={data}
      scopeName={selectedPlant ? selectedPlant.name : "ทุก Plant (ภาพรวมทั้งหมด)"}
      role={session.profile.role}
      userId={session.userId}
    />
  );
}
