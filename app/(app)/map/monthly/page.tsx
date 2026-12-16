import type { Metadata } from "next";
import { requireSeeAll } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { isPM } from "@/lib/roles";
import { computePlotCheck, monthOf, parseStoredCheck, periodOf, type StoredCheck } from "@/lib/plot-check";
import { loadPlotCheckSettings, plantsWithBoundaries } from "@/lib/plot-check-run";
import { PlotCheckView } from "@/components/map/plot-check-view";

export const metadata: Metadata = { title: "เช็กแปลงทุก 2 สัปดาห์" };
export const maxDuration = 60;

/** Step 44: monthly checkpoint per plot (NDVI vs last month and vs plots of a similar age since cut) + next-cut forecast. */
export default async function MonthlyPlotCheckPage({ searchParams }: { searchParams: Promise<{ month?: string; plant?: string }> }) {
  const [{ month: monthParam, plant: plantParam }, session, plants] = await Promise.all([searchParams, requireSeeAll(), getPlants()]);
  const supabase = await createClient();
  const today = todayInBangkok();
  const [{ ready, settings }, monthsRes, withBoundary] = await Promise.all([
    loadPlotCheckSettings(supabase),
    supabase.from("plot_checks").select("check_month").order("check_month", { ascending: false }).limit(500),
    plantsWithBoundaries(supabase),
  ]);
  const months = [...new Set(((monthsRes.data ?? []) as { check_month: string }[]).map((r) => String(r.check_month).slice(0, 10)))];
  const current = periodOf(today, settings) ?? monthOf(today);
  const month = monthParam && months.includes(monthParam) ? monthParam : (months[0] ?? current);

  let checks: StoredCheck[] = [];
  let preview = false;
  if (ready && months.length) {
    const { data } = await supabase.from("plot_checks").select("*").eq("check_month", month);
    checks = ((data ?? []) as Record<string, unknown>[]).map(parseStoredCheck);
  } else if (withBoundary.length) {
    // No stored check yet: show what the check would say on the newest images (nothing is saved or emailed)
    preview = true;
    const res = await Promise.all(withBoundary.map((id) => computePlotCheck(supabase, id, today, settings).catch(() => null)));
    checks = res
      .filter((c): c is NonNullable<typeof c> => !!c)
      .map((c) => ({ ...c, id: c.plantId, checkMonth: current, checkedAt: new Date().toISOString(), pullNote: c.note, emailedAt: null, emailNote: null }));
  }
  const order = plants.map((p) => p.id);
  checks.sort((a, b) => order.indexOf(a.plantId) - order.indexOf(b.plantId));

  return (
    <PlotCheckView
      key={`${month}-${preview}`}
      ready={ready}
      preview={preview}
      month={month}
      months={months}
      today={today}
      current={current}
      checks={checks}
      plants={plants.filter((p) => withBoundary.includes(p.id)).map((p) => ({ id: p.id, name: p.source || p.name }))}
      initialPlant={plantParam ?? null}
      settings={settings}
      canManage={isPM(session.profile.role)}
    />
  );
}
