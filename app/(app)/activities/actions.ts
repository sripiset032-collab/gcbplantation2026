"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_STATUSES, REPAIR_STAGE, STAGES } from "@/lib/constants";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";
import { canLogWork, isPM, PM_ONLY_ERROR } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";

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
  /** Step 29b: undefined = ฟอร์มไม่มีส่วนนี้ (ยังไม่ได้รัน SQL) — ไม่แตะค่าเดิม */
  details?: ActivityDetailsInput;
  /** Step 29b: บิลค่าใช้จ่ายที่ผูกกับกิจกรรมนี้ (undefined = ไม่แตะ) */
  expense_ids?: string[];
}

export interface ActivityDetailsInput {
  responsible_name: string;
  contractor: string;
  plan_end_date: string | null;
  actual_end_date: string | null;
  labor_count: number | null;
  labor_hours: number | null;
  machine_name: string;
  machine_hours: number | null;
  fuel_liters: number | null;
  water_m3: number | null;
  pump_hours: number | null;
  fertilizer_type: string;
  fertilizer_kg: number | null;
  result_note: string;
  issue_note: string;
  evidence: { stage: "before" | "during" | "after" | "doc"; url: string }[];
  status_hold: "" | "ระงับชั่วคราว" | "ยกเลิก";
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NEEDS_SQL = "ยังไม่ได้รัน SQL ขั้นที่ 20 (step20-multi-plot-cut.sql) ใน Supabase จึงยังเลือกหลายแปลง/ใส่ตัน/ใส่ไร่ไม่ได้";

const okNum = (x: number | null) => x === null || (Number.isFinite(x) && x >= 0);

function validate(input: ActivityInput): string | null {
  if (!input.plant_id) return "กรุณาเลือก Plant";
  if (!input.plots.length) return "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง";
  if (new Set(input.plots.map((p) => p.sub_plot_id)).size !== input.plots.length) return "เลือกแปลงซ้ำกัน";
  if (!Number.isInteger(input.stage_index) || input.stage_index < 0 || input.stage_index >= STAGES.length) return "กรุณาเลือกขั้นตอน";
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
  const d = input.details;
  if (d) {
    for (const x of [d.labor_count, d.labor_hours, d.machine_hours, d.fuel_liters, d.water_m3, d.pump_hours, d.fertilizer_kg])
      if (!okNum(x)) return "ตัวเลขทรัพยากรต้องไม่ติดลบ";
    if (d.labor_count !== null && !Number.isInteger(d.labor_count)) return "จำนวนแรงงานต้องเป็นจำนวนเต็ม";
    for (const x of [d.plan_end_date, d.actual_end_date]) if (x && !DATE_RE.test(x)) return "รูปแบบวันที่ไม่ถูกต้อง";
    if (d.plan_end_date && input.plan_date && d.plan_end_date < input.plan_date) return "วันครบกำหนดต้องไม่ก่อนวันเริ่มตามแผน";
    if (d.actual_end_date && input.actual_date && d.actual_end_date < input.actual_date) return "วันเสร็จจริงต้องไม่ก่อนวันเริ่มทำจริง";
    if (d.evidence.length > 20) return "แนบหลักฐานได้ไม่เกิน 20 ไฟล์";
  }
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

const NEEDS_69 = "ยังไม่ได้รัน SQL ขั้นที่ 69 (step69-repair-stage.sql) ใน Supabase จึงบันทึกขั้นงานซ่อมไม่ได้";

/** Stage index of เก็บเกี่ยว */
const HARVEST_STAGE = 3;
const HARVEST_ONLY =
  "การตัดใหม่ต้องส่งให้ Project manager อนุมัติ (กด ส่งให้ PM อนุมัติ) หรือบันทึกที่หน้า ส่งมอบลูกค้า เพื่อไม่ให้บันทึกซ้ำ";

/**
 * Step 54/55: a harvest is recorded through a delivery, or as a cut request a Project manager approves. A new manual harvest, or turning another
 * activity into a harvest, is refused; an older manual harvest can still be edited or deleted.
 */
async function harvestAllowed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  groupId: string | null,
  legacyId: string | null,
): Promise<boolean> {
  if (!groupId && !legacyId) return false;
  const q = supabase.from("activities").select("stage_index").limit(50);
  const { data, error } = await (groupId ? q.eq("group_id", groupId) : q.eq("id", legacyId ?? ""));
  if (error || !data?.length) return false;
  return (data as { stage_index: number | null }[]).every((r) => r.stage_index === HARVEST_STAGE);
}

const rpcMissing = (code?: string) => code === "PGRST202" || code === "42883";

export type SaveActivityResult = { ok: true; groupId: string | null } | { ok: false; error: string; groupId?: string };

const WORK_AREAS_SQL = "ยังไม่ได้รัน SQL ของ step 27 (step27-activity-areas.sql) ใน Supabase";
const DETAILS_SQL = "ยังไม่ได้รัน SQL ของ step 29b (step29b-activity-details.sql) ใน Supabase";

export async function saveActivity(input: ActivityInput): Promise<SaveActivityResult> {
  return saveActivityCore(input, false);
}

/** allowHarvest: only for a cut request the Project manager approved (step 55) */
async function saveActivityCore(input: ActivityInput, allowHarvest: boolean): Promise<SaveActivityResult> {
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
  if (input.stage_index === HARVEST_STAGE && !allowHarvest && !(await harvestAllowed(supabase, input.group_id, input.legacy_id)))
    return { ok: false, error: HARVEST_ONLY };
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
    if (gid && (input.details || input.expense_ids)) {
      const problems: string[] = [];
      if (input.details) {
        const { error: e } = await supabase.rpc("set_activity_details", { p_group: gid, p_details: input.details });
        if (e) problems.push(`รายละเอียด/ทรัพยากร: ${rpcMissing(e.code) ? DETAILS_SQL : thaiDbError(e)}`);
      }
      if (input.expense_ids) {
        const { error: e } = await supabase.rpc("set_activity_expense_links", { p_group: gid, p_expense_ids: input.expense_ids });
        if (e) problems.push(`ผูกค่าใช้จ่าย: ${rpcMissing(e.code) ? DETAILS_SQL : e.message || thaiDbError(e)}`);
      }
      if (problems.length) {
        refresh();
        return { ok: false, groupId: gid, error: `บันทึกกิจกรรมแล้ว แต่ ${problems.join(" · ")}` };
      }
    }
    refresh();
    revalidatePath("/map");
    return { ok: true, groupId: gid };
  }
  if ((error.code === "23514" || error.code === "23502") && input.stage_index === REPAIR_STAGE) return { ok: false, error: NEEDS_69 };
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
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ลบกิจกรรมได้" };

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

/** Step 29b: ผู้บริหารตั้งเป้าหมาย/เกณฑ์ต่อ Plant (ใช้แจ้งเตือนและเทียบผล) */
export interface TargetsInput {
  plant_id: string;
  target_yield_ton_rai: number | null;
  cuts_per_year: number | null;
  irrigation_every_days: number | null;
  water_m3_per_rai: number | null;
  water_tolerance_pct: number | null;
  target_cost_per_rai: number | null;
  target_cost_per_ton: number | null;
}

export async function saveOperationTargets(input: TargetsInput): Promise<ActionResult> {
  const { profile, userId } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะ Project manager เท่านั้นที่ตั้งเป้าหมายได้" };
  if (!input.plant_id) return { ok: false, error: "กรุณาเลือก Plant" };
  const vals = [input.target_yield_ton_rai, input.cuts_per_year, input.irrigation_every_days, input.water_m3_per_rai, input.target_cost_per_rai, input.target_cost_per_ton];
  if (vals.some((v) => v !== null && (!Number.isFinite(v) || v <= 0))) return { ok: false, error: "ค่าเป้าหมายต้องมากกว่า 0 (เว้นว่างได้)" };
  if (input.irrigation_every_days !== null && !Number.isInteger(input.irrigation_every_days)) return { ok: false, error: "รอบให้น้ำต้องเป็นจำนวนวันเต็ม" };
  if (input.water_tolerance_pct !== null && !(input.water_tolerance_pct >= 0 && input.water_tolerance_pct <= 500)) return { ok: false, error: "ค่าเผื่อปริมาณน้ำต้องอยู่ระหว่าง 0–500%" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("operation_targets")
    .upsert({ ...input, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "plant_id" });
  if (error) return { ok: false, error: error.code === "42P01" || error.code === "PGRST205" ? DETAILS_SQL : thaiDbError(error) };
  revalidatePath("/activities");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Step 55: การตัดจากหน้ากิจกรรม = คำขอรอ Project manager อนุมัติ / รวมกับใบส่งมอบ
// ---------------------------------------------------------------------------

const CUT_SQL = "ยังไม่ได้รัน SQL ของ step 55 (step55-cut-requests.sql) ใน Supabase";
const tableMissing = (code?: string) => code === "42P01" || code === "PGRST205" || rpcMissing(code);
const round2 = (x: number) => Math.round(x * 100) / 100;

function refreshCuts() {
  refresh();
  revalidatePath("/activities/cut-review");
  revalidatePath("/map");
}

/** Admin / staff / PM: ส่งการตัดให้ PM อนุมัติ (ยังไม่เข้าตารางกิจกรรม) */
export async function submitCutRequest(input: ActivityInput): Promise<SaveActivityResult> {
  const { userId, profile } = await requireSession();
  if (!canLogWork(profile.role)) return { ok: false, error: NO_PERMISSION };
  if (input.group_id || input.legacy_id) return { ok: false, error: "การตัดที่ส่งขออนุมัติต้องเป็นรายการใหม่" };
  const req: ActivityInput = { ...input, stage_index: HARVEST_STAGE };
  delete req.expense_ids;
  const problem = validate(req);
  if (problem) return { ok: false, error: problem };
  const rai = req.plots.reduce((s, p) => s + (p.actual_rai ?? 0), 0);
  const supabase = await createClient();
  const { error } = await supabase.from("cut_requests").insert({
    plant_id: req.plant_id,
    actual_date: req.actual_date || null,
    task_name: req.task_name.trim(),
    sub_plot_ids: req.plots.map((p) => p.sub_plot_id),
    total_rai: rai > 0 ? round2(rai) : null,
    payload: req,
    created_by: userId,
  });
  if (error) return { ok: false, error: tableMissing(error.code) ? CUT_SQL : thaiDbError(error) };
  refreshCuts();
  return { ok: true, groupId: null };
}

interface CutRequestRow {
  id: string;
  plant_id: string;
  status: string;
  payload: ActivityInput;
  created_by: string | null;
}

async function pendingRequest(id: string): Promise<CutRequestRow | string> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cut_requests")
    .select("id, plant_id, status, payload, created_by")
    .eq("id", id)
    .maybeSingle<CutRequestRow>();
  if (error) return tableMissing(error.code) ? CUT_SQL : thaiDbError(error);
  if (!data || data.status !== "pending") return "ไม่พบคำขอ หรือคำขอนี้ถูกอนุมัติ/ไม่อนุมัติไปแล้ว";
  return data;
}

/** PM: อนุมัติแยก (ตัดแล้วยังไม่ได้ส่ง) → สร้างกิจกรรมเก็บเกี่ยวจากข้อมูลในคำขอ */
export async function approveCutRequest(id: string, note = ""): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };
  const r = await pendingRequest(id);
  if (typeof r === "string") return { ok: false, error: r };
  const payload: ActivityInput = { ...r.payload, group_id: null, legacy_id: null, stage_index: HARVEST_STAGE };
  const res = await saveActivityCore(payload, true);
  const gid = res.ok ? res.groupId : res.groupId ?? null;
  if (!gid) return { ok: false, error: res.ok ? "บันทึกกิจกรรมไม่สำเร็จ" : res.error };
  // คนบันทึกยังเป็นเจ้าของกิจกรรม (ไม่ใช่ PM ที่กดอนุมัติ)
  if (r.created_by) {
    try {
      await createAdminClient().from("activities").update({ created_by: r.created_by }).eq("group_id", gid);
    } catch {
      // ไม่มี service key: กิจกรรมยังบันทึกแล้ว เพียงแต่ชื่อผู้บันทึกเป็น PM
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_cut_request", { p_request: id, p_status: "approved", p_group: gid, p_note: note });
  refreshCuts();
  if (error) return { ok: false, error: `สร้างกิจกรรมแล้ว แต่ปิดคำขอไม่สำเร็จ: ${thaiDbError(error)}` };
  return res.ok ? { ok: true } : { ok: false, error: `อนุมัติแล้ว แต่ ${res.error}` };
}

/** PM: ไม่อนุมัติ */
export async function rejectCutRequest(id: string, note = ""): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_cut_request", { p_request: id, p_status: "rejected", p_group: null, p_note: note });
  if (error) return { ok: false, error: rpcMissing(error.code) ? CUT_SQL : thaiDbError(error) };
  refreshCuts();
  return { ok: true };
}

/** คนบันทึก (หรือ PM): ยกเลิกคำขอที่ยังรออนุมัติ */
export async function deleteCutRequest(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("cut_requests").delete().eq("id", id).eq("status", "pending").select("id");
  if (error) return { ok: false, error: tableMissing(error.code) ? CUT_SQL : thaiDbError(error) };
  if (!data?.length) return { ok: false, error: "ยกเลิกไม่ได้ (อนุมัติไปแล้ว หรือไม่ใช่คำขอของคุณ)" };
  refreshCuts();
  return { ok: true };
}

export type RaiFrom = "activity" | "delivery";

/**
 * PM: รวมคำขอกับใบส่งมอบ · ไร่ตาม raiFrom · ตันจากใบส่งมอบ · วงพื้นที่และรูปรวมกัน
 * แปลงในคำขอที่ไม่อยู่ในใบส่งมอบนี้ จะกลับเป็นคำขอใหม่ (รออนุมัติ) ให้รวมกับใบอื่นหรืออนุมัติแยก
 */
export async function mergeCutRequest(id: string, deliveryId: string, raiFrom: RaiFrom): Promise<ActionResult & { left?: number }> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };
  const r = await pendingRequest(id);
  if (typeof r === "string") return { ok: false, error: r };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("merge_cut_request", {
    p_request: id,
    p_delivery: deliveryId,
    p_rai_from: raiFrom,
  });
  if (error) return { ok: false, error: rpcMissing(error.code) ? CUT_SQL : thaiDbError(error) };
  const left = new Set((data as string[] | null) ?? []);
  if (left.size) {
    const plots = r.payload.plots.filter((p) => left.has(p.sub_plot_id));
    const rai = plots.reduce((s, p) => s + (p.actual_rai ?? 0), 0);
    let failed = false;
    try {
      const { error: e } = await createAdminClient()
        .from("cut_requests")
        .insert({
          plant_id: r.plant_id,
          actual_date: r.payload.actual_date || null,
          task_name: r.payload.task_name,
          sub_plot_ids: plots.map((p) => p.sub_plot_id),
          total_rai: rai > 0 ? round2(rai) : null,
          payload: { ...r.payload, plots },
          created_by: r.created_by,
        });
      failed = Boolean(e);
    } catch {
      failed = true;
    }
    if (failed) {
      refreshCuts();
      return { ok: false, error: `รวมแล้ว แต่มี ${left.size} แปลงที่ไม่อยู่ในใบส่งมอบนี้ สร้างคำขอใหม่ไม่สำเร็จ กรุณาบันทึกแปลงนั้นใหม่` };
    }
  }
  refreshCuts();
  revalidatePath("/deliveries");
  return { ok: true, left: left.size };
}

/** PM: รวมรายการเก็บเกี่ยวที่บันทึกเองไว้ก่อน (ซ้ำกับใบส่งมอบ) แล้วลบรายการนั้น */
export async function mergeManualHarvest(
  target: { groupId: string | null; legacyId: string | null },
  deliveryId: string,
  raiFrom: RaiFrom,
): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };
  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_manual_harvest", {
    p_group: target.groupId,
    p_legacy_id: target.legacyId,
    p_delivery: deliveryId,
    p_rai_from: raiFrom,
  });
  if (error) return { ok: false, error: rpcMissing(error.code) ? CUT_SQL : thaiDbError(error) };
  refreshCuts();
  revalidatePath("/deliveries");
  return { ok: true };
}
