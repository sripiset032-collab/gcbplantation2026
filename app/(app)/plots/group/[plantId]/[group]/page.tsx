import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { canSeeProfit, requireSession } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { loadPlotDetail } from "@/lib/plot-detail";
import { plotGroupOf } from "@/lib/plot-links";
import { createClient } from "@/lib/supabase/server";
import { PlotDetailView } from "@/components/plots/plot-detail-view";

type Params = Promise<{ plantId: string; group: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { group } = await params;
  return { title: `แปลง ${decodeURIComponent(group)}` };
}

/** Main plot page, e.g. "A1" = every sub-plot A1-1, A1-2, … of that plant together. */
export default async function PlotGroupPage({ params }: { params: Params }) {
  const [{ plantId, group: rawGroup }, session, plants] = await Promise.all([params, requireSession(), getPlants()]);
  const group = decodeURIComponent(rawGroup).toUpperCase();
  const plant = plants.find((p) => p.id === plantId);
  if (!plant) notFound();

  const supabase = await createClient();
  const { data } = await supabase.from("sub_plots").select("id, name").eq("plant_id", plant.id);
  const members = ((data ?? []) as { id: string; name: string }[])
    .filter((s) => plotGroupOf(s.name) === group)
    .sort((a, b) => a.name.localeCompare(b.name, "th", { numeric: true }));
  if (!members.length) notFound();

  const today = todayInBangkok();
  const detail = await loadPlotDetail(supabase, { plant, subPlotIds: members.map((m) => m.id), today });

  return (
    <PlotDetailView
      detail={detail}
      today={today}
      showProfit={canSeeProfit(session.profile)}
      kind="group"
      title={group}
      siblings={members}
      group={group}
    />
  );
}
