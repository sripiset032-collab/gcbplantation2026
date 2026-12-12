"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_STATUSES } from "@/lib/constants";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";

/** One sub-plot inside an activity (step 20: an activity can cover many plots) */
export interface ActivityPlotInput {
  sub_plot_id: string;
  /** ไร่ตามแผน / ไร่ที่ทำจริง — when set (and the plot has an area) the % is computed from them */
  plan_rai: number | null;
  actual_rai: number | null;
  /** Used when the plot has no area */
  plan_percent: number;
  actual_percent: number;
  /** ตันที่ตัดได้ (harvest) */
  tons: number | null;
  /** Step 27: circles drawn on the map · undefined = not touched (keep what is saved) */
  work_areas?: WorkCircle[];
}

export interface ActivityInput {
  /** Set when editing an activity saved since step 20 */
  group_id: string | null;
  /** Set when editing an older single-plot activity */
  legacy_id: string | null;
  plant_id: string;
  stage_index: number;
  task_name: string;
  plan_date: string | null;
  actual_date: string | null;
  status: string;
  photo_url: string | null;
  plots: ActivityPlotInput[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NEEDS_SQL = "ยังไม่ได้รัน SQL ขั้นที่ 20 (step20-multi-plot-cut.sql) ใน Supabase จึงยังเลือกหลายแปลง/ใส่ตัน/ใส่ไร่ไม่ได้";

const okNum = (x: number | null) => x === null || (Number.isFinite(x) && x >= 0);

function validate(input: ActivityInput): string | null {
  if (!input.plant_id) return "กรุณาเลือก Plant";
  if (!input.plots.length) return "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง";
  if (new Set(input.plots.map((p) => p.sub_plot_id)).size !== input.plots.length) return "เลือกแปลงซ้ำกัน";
  if (!Number.isInteger(input.stage_index) || input.stage_index < 0 || input.stage_index > 4) return "กรุณาเลือกขั้นตอน";
  if (!input.task_name.trim()) return "กรุณากรอกชื่อกิจกรรม";
  for (const p of input.plots) {
    if (!p.sub_plot_id) return "กรุณาเลือกแปลงย่อย";
    for (const pct of [p.plan_percent, p.actual_percent]) {
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) return "เปอร์เซ็นต์ต้องอยู่ระหว่าง 0–100";
    }
    if (!okNum(p.plan_rai) || !okNum(p.actual_rai)) return "จำนวนไร่ต้องเป็นตัวเลขไม่ติดลบ";
    if (!okNum(p.tons)) return "จำนวนตันต้องเป็นตัวเลขไม่ติดลบ";
  }
  for (const d of [input.plan_date, input.actual_date]) {
    if (d && !DATE_RE.test(d)) return "รูปแบบวันที่ไม่ถูกต้อง";
  }
  if (!(ACTIVITY_STATUSES as readonly string[]).includes(input.status)) return "กรุณาเลือกสถานะ";
  return null;
}

function refresh() {
  revalidatePath("/activities");
  revalidatePath("/dashboard");
  revalidatePath("/expenses");
  revalidatePath("/deliveries");
}

const LINKED = "กิจกรรมนี้สร้างอัตโนมัติจากการส่งมอบ กรุณาแก้ไขหรือลบที่หน้า ส่งมอบลูกค้า";

/** Step 24b: harvest rows made from a delivery are edited through the delivery only */
async function linkedToDelivery(
  supabase: Awaited<ReturnType<typeof createClient>>,
  groupId: string | null,
  legacyId: string | null,
): Promise<boolean> {
  if (!groupId && !legacyId) return false;
  const q = supabase.from("activities").select("delivery_id").not("delivery_id", "is", null).limit(1);
  const { data, error } = await (groupId ? q.eq("group_id", groupId) : q.eq("id", legacyId ?? ""));
  return !error && Boolean(data?.length);
}

const rpcMissing = (code?: string) => code === "PGRST202" || code === "42883";

export type SaveActivityResult = { ok: true; groupId: string | null } | { ok: false; error: string; groupId?: string };

const WORK_AREAS_SQL = "ยังไม่ได้รัน SQL ของ step 27 (step27-activity-areas.sql) ใน Supabase";

export async function saveActivity(input: ActivityInput): Promise<SaveActivityResult> {
  const { userId } = await requireSession();
  const problem = validate(input);
  if (problem) return { ok: false, error: problem };

  const header = {
    plant_id: input.plant_id,
    stage_index: input.stage_index,
    task_name: input.task_name.trim(),
    plan_date: input.plan_date || null,
    actual_date: input.actual_date || null,
    status: input.status,
    photo_url: input.photo_url || null,
  };

  const supabase = await createClient();
  if (await linkedToDelivery(supabase, input.group_id, input.legacy_id))
    return { ok: false, error: LINKED };
  const withAreas = input.plots.filter((p) => p.work_areas !== undefined);
  const { data: groupId, error } = await supabase.rpc("save_activity_group", {
    p_group: input.group_id,
    p_legacy_id: input.legacy_id,
    p_header: header,
    p_plots: input.plots.map((p) => {
      const rest: Partial<ActivityPlotInput> = { ...p };
      delete rest.work_areas;
      return rest;
    }),
  });
  if (!error) {
    const gid = (groupId as string | null) ?? input.group_id;
    if (withAreas.length && gid) {
      const { error: e } = await supabase.rpc("set_activity_work_areas", {
        p_group: gid,
        p_areas: withAreas.map((p) => ({ sub_plot_id: p.sub_plot_id, circles: cleanCircles(p.work_areas) })),
      });
      if (e) {
        refresh();
        const why = rpcMissing(e.code) ? WORK_AREAS_SQL : thaiDbError(e);
        return { ok: false, groupId: gid, error: `บันทึกกิจกรรมแล้ว แต่บันทึกพื้นที่ที่วาดไม่สำเร็จ: ${why}` };
      }
    }
    refresh();
    revalidatePath("/map");
    return { ok: true, groupId: gid };
  }
  if (!rpcMissing(error.code)) return { ok: false, error: thaiDbError(error) };

  // Before the step-20 SQL: a plain single-plot activity still saves the old way
  const [plot] = input.plots;
  if (
    input.plots.length > 1 ||
    input.group_id ||
    plot.tons !== null ||
    plot.actual_rai !== null ||
    plot.plan_rai !== null ||
    plot.work_areas?.length
  ) {
    return { ok: false, error: NEEDS_SQL };
  }
  const row = {
    ...header,
    sub_plot_id: plot.sub_plot_id,
    stage_name: "",
    plan_percent: plot.plan_percent,
    actual_percent: plot.actual_percent,
  };
  if (input.legacy_id) {
    const { data, error: e } = await supabase.from("activities").update(row).eq("id", input.legacy_id).select("id");
    if (e) return { ok: false, error: thaiDbError(e) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { error: e } = await supabase.from("activities").insert({ ...row, created_by: userId });
    if (e) {
      if (e.code === "42501") return { ok: false, error: "คุณบันทึกกิจกรรมได้เฉพาะ Plant ที่ได้รับมอบหมายเท่านั้น" };
      return { ok: false, error: thaiDbError(e) };
    }
  }
  refresh();
  return { ok: true, groupId: null };
}

/** Deletes the whole activity (every plot in it) */
export async function deleteActivity(target: { groupId: string | null; legacyId: string | null }): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะผู้บริหารเท่านั้นที่ลบกิจกรรมได้" };

  const supabase = await createClient();
  if (await linkedToDelivery(supabase, target.groupId, target.legacyId)) return { ok: false, error: LINKED };
  const query = supabase.from("activities").delete();
  const filtered = target.groupId ? query.eq("group_id", target.groupId) : query.eq("id", target.legacyId ?? "");
  const { data, error } = await filtered.select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}
