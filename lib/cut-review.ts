import { createClient } from "@/lib/supabase/server";
import type { ActivityInput } from "@/app/(app)/activities/actions";

/**
 * Step 55: หน้า "รออนุมัติการตัด"
 * - คำขอบันทึกการตัดจากหน้ากิจกรรม (ยังไม่นับในพื้นที่ตัด/รายงาน) + ใบส่งมอบที่น่าจะเป็นการตัดเดียวกัน
 * - รายการเก็บเกี่ยวที่บันทึกเองไว้ก่อน ที่ซ้ำกับใบส่งมอบ (ให้ PM รวมทีละคู่)
 */

/** วันที่ห่างกันได้กี่วันจึงถือว่าอาจเป็นการตัดเดียวกัน */
export const MATCH_DAYS = 2;

export interface CutPlot {
  subPlotId: string;
  name: string;
  areaRai: number;
  rai: number | null;
  tons: number | null;
  /** Step 65: ใบขายไม่ได้แยกตัน ระบบประมาณให้ */
  tonsEstimated: boolean;
  circles: number;
}

export interface CutSide {
  date: string | null;
  plots: CutPlot[];
  totalRai: number | null;
  totalTons: number | null;
  photos: number;
}

export interface DeliveryCandidate {
  deliveryId: string;
  label: string;
  side: CutSide;
  /** แปลงที่ตรงกัน */
  overlap: number;
  dayDiff: number | null;
}

export interface PendingCut {
  id: string;
  plantName: string;
  taskName: string;
  creatorId: string | null;
  creatorName: string;
  createdAt: string;
  side: CutSide;
  candidates: DeliveryCandidate[];
}

export interface ManualDuplicate {
  key: string;
  groupId: string | null;
  legacyId: string | null;
  plantName: string;
  taskName: string;
  creatorName: string;
  side: CutSide;
  candidates: DeliveryCandidate[];
}

export interface CutHistory {
  id: string;
  status: "approved" | "merged" | "rejected";
  plantName: string;
  taskName: string;
  date: string | null;
  totalRai: number | null;
  creatorName: string;
  reviewerName: string;
  reviewedAt: string | null;
  dnLabel: string | null;
  raiFrom: "activity" | "delivery" | null;
  note: string | null;
}

export interface CutReviewData {
  ready: boolean;
  pending: PendingCut[];
  duplicates: ManualDuplicate[];
  history: CutHistory[];
}

interface HarvestRow {
  id: string;
  group_id: string | null;
  delivery_id: string | null;
  plant_id: string;
  sub_plot_id: string;
  task_name: string;
  actual_date: string | null;
  plan_date: string | null;
  actual_rai: number | null;
  tons: number | null;
  work_areas: unknown[] | null;
  photo_url: string | null;
  evidence: unknown[] | null;
  created_by: string | null;
}

interface RequestRow {
  id: string;
  plant_id: string;
  actual_date: string | null;
  task_name: string;
  total_rai: number | null;
  payload: ActivityInput;
  status: CutHistory["status"] | "pending";
  created_by: string | null;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  merged_delivery_id: string | null;
  rai_from: CutHistory["raiFrom"];
}

const n = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number(x));
const sum = (xs: (number | null)[]) => (xs.some((x) => x !== null) ? xs.reduce<number>((s, x) => s + (x ?? 0), 0) : null);

function dayDiff(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  return Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000);
}

function sideOf(date: string | null, plots: CutPlot[], photos: number): CutSide {
  return { date, plots, totalRai: sum(plots.map((p) => p.rai)), totalTons: sum(plots.map((p) => p.tons)), photos };
}

function candidatesFor(
  plantId: string,
  date: string | null,
  plotIds: string[],
  deliveries: { deliveryId: string; plantId: string; label: string; side: CutSide }[],
): DeliveryCandidate[] {
  const mine = new Set(plotIds);
  return deliveries
    .filter((d) => d.plantId === plantId)
    .map((d) => ({
      deliveryId: d.deliveryId,
      label: d.label,
      side: d.side,
      overlap: d.side.plots.filter((p) => mine.has(p.subPlotId)).length,
      dayDiff: dayDiff(date, d.side.date),
    }))
    .filter((c) => c.overlap > 0 && c.dayDiff !== null && c.dayDiff <= MATCH_DAYS)
    .sort((a, b) => b.overlap - a.overlap || (a.dayDiff ?? 99) - (b.dayDiff ?? 99))
    .slice(0, 5);
}

export async function loadCutReview(plants: { id: string; name: string }[]): Promise<CutReviewData> {
  const supabase = await createClient();
  const since = new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10);

  const [reqRes, actRes, subRes, profRes, estRes] = await Promise.all([
    supabase.from("cut_requests").select("*").order("created_at", { ascending: false }).limit(200),
    supabase
      .from("activities")
      .select(
        "id, group_id, delivery_id, plant_id, sub_plot_id, task_name, actual_date, plan_date, actual_rai, tons, work_areas, photo_url, evidence, created_by",
      )
      .eq("stage_index", 3)
      .or(`actual_date.gte.${since},and(actual_date.is.null,plan_date.gte.${since})`)
      .limit(5000),
    supabase.from("sub_plots").select("id, name, area_rai").limit(5000),
    supabase.from("profiles").select("id, full_name").limit(1000),
    // error = SQL 65 ยังไม่ได้รัน → ไม่มีค่าประมาณ
    supabase.from("delivery_plots").select("delivery_id, sub_plot_id").eq("tons_estimated", true).limit(5000),
  ]);

  if (reqRes.error) return { ready: false, pending: [], duplicates: [], history: [] };

  const plantName = new Map(plants.map((p) => [p.id, p.name]));
  const sub = new Map(
    ((subRes.data ?? []) as { id: string; name: string; area_rai: number }[]).map((s) => [s.id, s]),
  );
  const person = new Map(((profRes.data ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const who = (id: string | null) => (id ? person.get(id) || "ผู้ใช้" : "–");
  const plotOf = (id: string, rai: number | null, tons: number | null, circles: number, tonsEstimated = false): CutPlot => ({
    subPlotId: id,
    name: sub.get(id)?.name ?? "แปลง",
    areaRai: Number(sub.get(id)?.area_rai ?? 0),
    rai,
    tons,
    tonsEstimated,
    circles,
  });

  const est = new Set((estRes.data ?? []).map((r) => `${r.delivery_id}|${r.sub_plot_id}`));
  const rows = (actRes.data ?? []) as unknown as HarvestRow[];
  const len = (x: unknown) => (Array.isArray(x) ? x.length : 0);

  // ใบส่งมอบ (รายการเก็บเกี่ยวอัตโนมัติ) · ชื่อจาก task_name "ตัดหญ้าส่งลูกค้า DN-… (ลูกค้า)"
  const byDelivery = new Map<string, HarvestRow[]>();
  const byManual = new Map<string, HarvestRow[]>();
  for (const r of rows) {
    if (r.delivery_id) byDelivery.set(r.delivery_id, [...(byDelivery.get(r.delivery_id) ?? []), r]);
    else {
      const k = r.group_id ?? r.id;
      byManual.set(k, [...(byManual.get(k) ?? []), r]);
    }
  }
  const deliveries = [...byDelivery.entries()].map(([deliveryId, rs]) => ({
    deliveryId,
    plantId: rs[0].plant_id,
    label: rs[0].task_name.replace(/^ตัดหญ้าส่งลูกค้า\s*/, ""),
    side: sideOf(
      rs[0].actual_date,
      rs.map((r) => plotOf(r.sub_plot_id, n(r.actual_rai), n(r.tons), len(r.work_areas), est.has(`${deliveryId}|${r.sub_plot_id}`))),
      len(rs[0].evidence),
    ),
  }));
  const dnLabel = new Map(deliveries.map((d) => [d.deliveryId, d.label]));

  const reqs = (reqRes.data ?? []) as RequestRow[];
  const pending: PendingCut[] = reqs
    .filter((r) => r.status === "pending")
    .reverse()
    .map((r) => {
      const plots = (r.payload?.plots ?? []).map((p) =>
        plotOf(p.sub_plot_id, n(p.actual_rai), n(p.tons), len(p.work_areas)),
      );
      const photos = len(r.payload?.details?.evidence) + (r.payload?.photo_url ? 1 : 0);
      return {
        id: r.id,
        plantName: plantName.get(r.plant_id) ?? "",
        taskName: r.task_name,
        creatorId: r.created_by,
        creatorName: who(r.created_by),
        createdAt: r.created_at,
        side: sideOf(r.actual_date, plots, photos),
        candidates: candidatesFor(
          r.plant_id,
          r.actual_date,
          plots.map((p) => p.subPlotId),
          deliveries,
        ),
      };
    });

  const duplicates: ManualDuplicate[] = [];
  for (const [key, rs] of byManual) {
    const date = rs[0].actual_date ?? rs[0].plan_date;
    const candidates = candidatesFor(
      rs[0].plant_id,
      date,
      rs.map((r) => r.sub_plot_id),
      deliveries,
    );
    if (!candidates.length) continue;
    duplicates.push({
      key,
      groupId: rs[0].group_id,
      legacyId: rs[0].group_id ? null : rs[0].id,
      plantName: plantName.get(rs[0].plant_id) ?? "",
      taskName: rs[0].task_name,
      creatorName: who(rs[0].created_by),
      side: sideOf(
        date,
        rs.map((r) => plotOf(r.sub_plot_id, n(r.actual_rai), n(r.tons), len(r.work_areas))),
        len(rs[0].evidence) + (rs[0].photo_url ? 1 : 0),
      ),
      candidates,
    });
  }
  duplicates.sort((a, b) => (b.side.date ?? "").localeCompare(a.side.date ?? ""));

  const history: CutHistory[] = reqs
    .filter((r) => r.status !== "pending")
    .sort((a, b) => (b.reviewed_at ?? "").localeCompare(a.reviewed_at ?? ""))
    .slice(0, 30)
    .map((r) => ({
      id: r.id,
      status: r.status as CutHistory["status"],
      plantName: plantName.get(r.plant_id) ?? "",
      taskName: r.task_name,
      date: r.actual_date,
      totalRai: n(r.total_rai),
      creatorName: who(r.created_by),
      reviewerName: who(r.reviewed_by),
      reviewedAt: r.reviewed_at,
      dnLabel: r.merged_delivery_id ? (dnLabel.get(r.merged_delivery_id) ?? "ใบส่งมอบ") : null,
      raiFrom: r.rai_from,
      note: r.review_note,
    }));

  return { ready: true, pending, duplicates, history };
}

/** จำนวนคำขอรออนุมัติ (ป้ายบนหน้ากิจกรรม) · null = ยังไม่ได้รัน SQL */
export async function countPendingCuts(): Promise<number | null> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("cut_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return error ? null : (count ?? 0);
}
