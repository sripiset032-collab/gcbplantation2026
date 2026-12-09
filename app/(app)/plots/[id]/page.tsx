import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { canSeeProfit, requireSession } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { loadPlotDetail } from "@/lib/plot-detail";
import { plotGroupOf } from "@/lib/plot-links";
import { createClient } from "@/lib/supabase/server";
import { PlotDetailView } from "@/components/plots/plot-detail-view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "ไม่พบแปลง" };
  const supabase = await createClient();
  const { data } = await supabase.from("sub_plots").select("name").eq("id", id).maybeSingle();
  return { title: data?.name ? `แปลง ${data.name}` : "รายละเอียดแปลง" };
}

export default async function PlotPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session, plants] = await Promise.all([params, requireSession(), getPlants()]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  const { data: sp } = await supabase.from("sub_plots").select("id, plant_id, name").eq("id", id).maybeSingle();
  const plant = sp ? plants.find((p) => p.id === sp.plant_id) : undefined;
  if (!sp || !plant) notFound();

  const today = todayInBangkok();
  const detail = await loadPlotDetail(supabase, { plant, subPlotIds: [sp.id], today });
  if (!detail.plots.length) notFound();

  const group = plotGroupOf(sp.name);
  const siblings = group
    ? detail.allPlots
        .filter((n) => plotGroupOf(n.name) === group)
        .map((n) => ({ id: n.id, name: n.name }))
    : [];

  return (
    <PlotDetailView
      detail={detail}
      today={today}
      showProfit={canSeeProfit(session.profile)}
      kind="plot"
      title={sp.name}
      siblings={siblings}
      group={siblings.length > 1 ? group : null}
    />
  );
}
