import type { Metadata } from "next";
import { requireSeeAll } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { addDays, lastWeeks, loadFuelReport, mondayOf } from "@/lib/fuel-report";
import { FuelView } from "@/components/fuel/fuel-view";
import { FuelDrawPanel } from "@/components/fuel/fuel-draw-panel";
import { loadDrawOptions } from "@/lib/fuel-draws";
import { canRecordMoney, writablePlantIdsOf } from "@/lib/roles";

export const metadata: Metadata = { title: "น้ำมัน ÷ ตันที่ตัด" };

type Search = Promise<{ plant?: string; weeks?: string; unit?: string; week?: string; scope?: string }>;

export default async function FuelPage({ searchParams }: { searchParams: Search }) {
  const [sp, session, plants] = await Promise.all([searchParams, requireSeeAll(), getPlants()]);
  const role = session.profile.role;

  const today = todayInBangkok();
  const weeksN = [4, 8, 13].includes(Number(sp.weeks)) ? Number(sp.weeks) : 8;
  const unit = sp.unit === "b" ? "b" : "l";
  const scope = sp.scope === "ytd" ? "ytd" : "month";
  const weeks = lastWeeks(today, weeksN);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  // load the previous week too, for "เทียบสัปดาห์ก่อน"
  const firstWeek = addDays(weeks[0].from, -7);
  const since = firstWeek < yearStart ? firstWeek : yearStart;
  const selectedWeek =
    sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) && sp.week >= since && sp.week <= today ? mondayOf(sp.week) : mondayOf(today);

  const plant = resolvePlant(plants, sp.plant);
  const drawIds = new Set(canRecordMoney(role) ? writablePlantIdsOf(session.profile, plants) : []);
  const supabase = await createClient();
  const [data, drawOptions] = await Promise.all([
    loadFuelReport(supabase, { since, plantId: plant?.id ?? null }),
    // step 43: เบิกน้ำมันได้เฉพาะ PM / Plantation staff
    loadDrawOptions(supabase, {
      plants: plants.filter((p) => drawIds.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
      today,
    }),
  ]);

  return (
    <FuelView
      data={data}
      today={today}
      weeks={weeks}
      selectedWeek={selectedWeek}
      unit={unit}
      scope={scope}
      weeksN={weeksN}
      plants={plants.map((p) => ({ code: p.code, name: p.name }))}
      plantCode={plant?.code ?? null}
      canEdit={role === "owner"}
      drawPanel={<FuelDrawPanel options={drawOptions} userId={session.userId} canManage={role === "owner"} />}
    />
  );
}
