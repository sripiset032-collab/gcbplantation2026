import type { Metadata } from "next";
import { requireSeeAll } from "@/lib/auth";
import { carbonPeriod, loadCarbon, PERIODS, type PeriodKey } from "@/lib/carbon";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { CarbonView } from "@/components/carbon/carbon-view";

export const metadata: Metadata = { title: "คาร์บอนจากกิจกรรม" };

/** Step 67: greenhouse gas per ton of grass, per rai and per plot, from the recorded work (internal use). */
export default async function CarbonPage({ searchParams }: { searchParams: Promise<{ plant?: string | string[]; p?: string }> }) {
  const [sp, , plants] = await Promise.all([searchParams, requireSeeAll(), getPlants()]);
  const plant = resolvePlant(plants, sp.plant);
  const key: PeriodKey = PERIODS.find((x) => x.key === sp.p)?.key ?? "3m";
  const period = carbonPeriod(key, todayInBangkok());
  const data = await loadCarbon(await createClient(), {
    ...period,
    plants: (plant ? [plant] : plants).map((p) => ({ id: p.id, name: p.source || p.name })),
  });
  return <CarbonView data={data} period={key} periodLabel={period.label} plantCode={plant?.code ?? null} scopeName={plant ? plant.source || plant.name : "ทุก Plant"} />;
}
