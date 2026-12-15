"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayInBangkok } from "@/lib/format";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { addDays, cycleWord, loadCropTasks, PLAN_TYPES, planTypeOf, plotCycles, templateFits, type AppliesTo, type ScheduledTask, type TaskKind } from "@/lib/crop-tasks";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendAssignEmail } from "@/lib/task-assign-email";
import { appBaseUrl } from "@/lib/email";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 17 (step17-crop-tasks.sql) ใน Supabase";

export interface TaskRecordInput {
  template_code: string;
  sub_plot_ids: string[];
  done_date: string;
  hours: string;
  answer: "" | "yes" | "no";
  amount_kg: string;
  stem_diameter_cm: string;
  stem_height_cm: string;
  stems_per_clump: string;
  note: string;
  /** true = mark as "ข้าม" (not needed) instead of recording a result */
  skip?: boolean;
}

function parseNum(v: string, label: string, max: number): { value: number | null; error?: string } {
  const s = v.trim().replace(/,/g, "");
  if (!s) return { value: null };
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > max) return { value: null, error: `${label}ไม่ถูกต้อง` };
  return { value: Math.round(n * 100) / 100 };
}

function buildRow(kind: TaskKind, input: TaskRecordInput): { row?: Record<string, unknown>; error?: string } {
  if (!DATE_RE.test(input.done_date)) return { error: "กรุณาเลือกวันที่ทำ" };
  if (input.done_date > todayInBangkok()) return { error: "วันที่ทำต้องไม่เกินวันนี้" };

  const hours = parseNum(input.hours, "จำนวนชั่วโมง", 48);
  const amount = parseNum(input.amount_kg, "ปริมาณปุ๋ย", 1_000_000);
  const diameter = parseNum(input.stem_diameter_cm, "ขนาดลำต้น", 1000);
  const height = parseNum(input.stem_height_cm, "ความสูง", 10_000);
  const stems = parseNum(input.stems_per_clump, "จำนวนต้นต่อกอ", 10_000);
  const bad = [hours, amount, diameter, height, stems].find((x) => x.error);
  if (bad) return { error: bad.error };

  if (input.skip)
    return {
      row: { done_date: input.done_date, note: input.note.trim().slice(0, 500), skipped: true, hours: null, answer: null, amount_kg: null, stem_diameter_cm: null, stem_height_cm: null, stems_per_clump: null },
    };

  const answer = input.answer === "yes" ? true : input.answer === "no" ? false : null;
  const row: Record<string, unknown> = {
    skipped: false,
    done_date: input.done_date,
    note: input.note.trim().slice(0, 500),
    hours: null,
    answer: null,
    amount_kg: null,
    stem_diameter_cm: null,
    stem_height_cm: null,
    stems_per_clump: null,
  };

  switch (kind) {
    case "water":
      // step 40: hours are optional (one-tap "เสร็จ" on งานวันนี้)
      row.hours = hours.value;
      break;
    case "germination":
    case "replant":
    case "weed":
      if (answer === null) return { error: "กรุณาเลือกผลการตรวจ" };
      row.answer = answer;
      break;
    case "fertilizer":
      if (answer === null) return { error: "กรุณาเลือกว่าใส่ปุ๋ยหรือไม่" };
      row.answer = answer;
      row.amount_kg = answer ? amount.value : null;
      break;
    case "harvest_check":
      if (diameter.value === null && height.value === null && stems.value === null)
        return { error: "กรุณากรอกค่าที่วัดได้อย่างน้อย 1 ช่อง" };
      row.stem_diameter_cm = diameter.value;
      row.stem_height_cm = height.value;
      row.stems_per_clump = stems.value;
      break;
  }
  return { row };
}

function refresh() {
  revalidatePath("/tasks");
  revalidatePath("/tasks/today");
}

/** Records one task for one or many sub-plots (same task, same answers). */
export async function recordTasks(input: TaskRecordInput): Promise<ActionResult & { saved?: number; note?: string }> {
  const { userId } = await requireSession();
  const ids = [...new Set(input.sub_plot_ids)].filter(Boolean);
  if (!ids.length) return { ok: false, error: "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง" };
  if (ids.length > 500) return { ok: false, error: "เลือกได้ครั้งละไม่เกิน 500 แปลง" };

  const supabase = await createClient();
  const { data: tpl, error: tplErr } = await supabase
    .from("crop_task_templates")
    .select("*")
    .eq("code", input.template_code)
    .maybeSingle<{ code: string; kind: TaskKind; repeat_after_cut?: boolean; applies_to?: AppliesTo | null }>();
  if (tplErr) return { ok: false, error: NOT_READY };
  const kind = tpl?.kind;
  if (!tpl || !kind) return { ok: false, error: "ไม่พบงานนี้ในแม่แบบ" };

  const built = buildRow(kind, input);
  if (!built.row) return { ok: false, error: built.error ?? "ข้อมูลไม่ถูกต้อง" };

  // Step 40: the cycle comes from the same schedule the page shows (cut rounds, first-cut-day watering),
  // so a recorded task always lands on the task the user saw.
  const { data: subs, error: spErr } = await supabase.from("sub_plots").select("id, plant_id").in("id", ids);
  if (spErr) return { ok: false, error: thaiDbError(spErr) };
  if ((subs ?? []).length !== ids.length) return { ok: false, error: "บางแปลงถูกลบไปแล้ว หรือคุณไม่มีสิทธิ์ในแปลงนั้น" };
  const sched = await loadCropTasks(supabase, { today: todayInBangkok() });
  const startOf = new Map<string, string>();
  for (const t of sched.tasks) if (t.template.code === tpl.code) startOf.set(t.subPlot.id, t.cycleStart);
  const appliesTo: AppliesTo = tpl.applies_to ?? (tpl.repeat_after_cut ? "both" : "plant");
  const plots = ((subs ?? []) as { id: string; plant_id: string }[]).map((s) => {
    let start = startOf.get(s.id) ?? null;
    if (!start) {
      // task not in the schedule now (e.g. its window already closed): fall back to the plot's cycle that fits
      const sp = sched.subPlots.find((x) => x.id === s.id);
      const c = sp ? plotCycles(sp).find((c) => templateFits({ appliesTo }, c.kind)) : null;
      start = c?.start ?? null;
    }
    return { ...s, cycle: start ? { start } : null };
  });
  const misfit = plots.find((s) => !s.cycle);
  if (misfit) {
    const sp = sched.subPlots.find((x) => x.id === misfit.id);
    return {
      ok: false,
      error: !sp || !plotCycles(sp).length ? "บางแปลงยังไม่ได้ตั้งวันเพาะปลูก" : `งาน "${tpl.code}" ไม่ใช่งานของรอบนี้ของแปลง ${sp.name}`,
    };
  }

  const starts = [...new Set(plots.map((s) => s.cycle!.start))];
  const { data: existing } = await supabase
    .from("crop_task_logs")
    .select("id, sub_plot_id, cycle_start")
    .eq("template_code", tpl.code)
    .in("sub_plot_id", ids)
    .in("cycle_start", starts);
  const existingBy = new Map<string, string>();
  for (const e of (existing ?? []) as { id: string; sub_plot_id: string; cycle_start: string }[])
    existingBy.set(`${e.sub_plot_id}|${String(e.cycle_start).slice(0, 10)}`, e.id);

  const inserts: Record<string, unknown>[] = [];
  const updateIds: string[] = [];
  for (const s of plots) {
    const start = s.cycle!.start;
    if (input.done_date < start && kind !== "water" && kind !== "planting")
      return { ok: false, error: "วันที่ทำต้องไม่ก่อนวันเริ่มรอบ (วันเพาะปลูกหรือวันตัด)" };
    const found = existingBy.get(`${s.id}|${start}`);
    if (found) updateIds.push(found);
    else
      inserts.push({
        ...built.row,
        plant_id: s.plant_id,
        sub_plot_id: s.id,
        template_code: tpl.code,
        cycle_start: start,
        created_by: userId,
      });
  }

  if (inserts.length) {
    const { error } = await supabase.from("crop_task_logs").insert(inserts);
    if (error) {
      if (error.code === "42501")
        return { ok: false, error: "คุณบันทึกได้เฉพาะแปลงใน Plant ที่ได้รับมอบหมายเท่านั้น" };
      return { ok: false, error: thaiDbError(error) };
    }
  }
  if (updateIds.length) {
    const { data, error } = await supabase.from("crop_task_logs").update(built.row).in("id", updateIds).select("id");
    if (error) return { ok: false, error: thaiDbError(error) };
    if ((data?.length ?? 0) < updateIds.length)
      return { ok: false, error: "บางแปลงมีคนอื่นบันทึกไว้แล้ว ให้ผู้ดูแลระบบเป็นผู้แก้ไข" };
  }

  // Step 34: a planting / cut that is recorded as done moves the plot's calendar on.
  let note = "";
  if (!input.skip && (kind === "planting" || kind === "cut")) note = await applyMilestone(kind, plots.map((p) => p.id), input.done_date);

  refresh();
  revalidatePath("/plants");
  return { ok: true, saved: plots.length, ...(note ? { note } : {}) };
}

/** planting done → planting date = that day (plan cleared); cut done → new cut cycle from that day. */
async function applyMilestone(kind: "planting" | "cut", ids: string[], date: string): Promise<string> {
  try {
    const admin = createAdminClient();
    if (kind === "planting") {
      const { data } = await admin
        .from("sub_plots")
        .update({ planting_date: date, planting_plan_date: null, planting_date_approx: false, last_cut_date: null })
        .in("id", ids)
        .is("planting_date", null)
        .select("id");
      return data?.length ? `ตั้งวันเพาะปลูก ${data.length} แปลงให้แล้ว ปฏิทินรดน้ำเริ่มนับจากวันนี้` : "";
    }
    const { data } = await admin
      .from("sub_plots")
      .update({ last_cut_date: date })
      .in("id", ids)
      .lt("planting_date", date)
      .or(`last_cut_date.is.null,last_cut_date.lt.${date}`)
      .select("id");
    return data?.length ? `เริ่มรอบตัดใหม่ ${data.length} แปลง (เจียนตอ/รดน้ำหลังตัดจะขึ้นต่อ)` : "";
  } catch {
    return "";
  }
}

export async function deleteTaskLog(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("crop_task_logs").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

/** Owner/Admin: set (or clear) the planting date of many sub-plots at once. */
export async function setPlantingDate(
  subPlotIds: string[],
  date: string | null,
  skipPast = false,
  opts: { approx?: boolean; fillCuts?: boolean } = {},
): Promise<ActionResult & { saved?: number; skipped?: number; cuts?: number }> {
  const { profile, userId } = await requireSession();
  if (profile.role === "staff") return { ok: false, error: "เฉพาะผู้บริหารหรือผู้ดูแลระบบเท่านั้นที่ตั้งวันเพาะปลูกได้" };
  const ids = [...new Set(subPlotIds)].filter(Boolean);
  if (!ids.length) return { ok: false, error: "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง" };
  if (date !== null && !DATE_RE.test(date)) return { ok: false, error: "กรุณาเลือกวันเพาะปลูก" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("sub_plots").update({ planting_date: date }).in("id", ids).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  // A new planting starts over: forget the previous cut (column exists after step-17b SQL).
  await supabase.from("sub_plots").update({ last_cut_date: null }).in("id", ids).not("last_cut_date", "is", null);
  // Step 34 columns (ignored before that SQL): approximate date for old plots, planned date no longer needed.
  await supabase.from("sub_plots").update({ planting_date_approx: Boolean(date && opts.approx), planting_plan_date: null }).in("id", ids);

  // Planted long ago: mark tasks whose window already closed as "ข้าม" so they don't show as overdue.
  let skipped = 0;
  if (date && skipPast) {
    const today = todayInBangkok();
    const { data: tpls } = await supabase.from("crop_task_templates").select("*").eq("active", true);
    const closed = ((tpls ?? []) as { code: string; day_offset: number; days_after: number; depends_on: string | null }[]).filter(
      (t) => !t.depends_on && addDays(date, Number(t.day_offset) + Number(t.days_after)) < today,
    );
    if (closed.length) {
      const { data: plots } = await supabase.from("sub_plots").select("id, plant_id").in("id", ids);
      const { data: have } = await supabase
        .from("crop_task_logs")
        .select("sub_plot_id, template_code")
        .in("sub_plot_id", ids)
        .eq("cycle_start", date);
      const done = new Set(((have ?? []) as { sub_plot_id: string; template_code: string }[]).map((h) => `${h.sub_plot_id}|${h.template_code}`));
      const rows = ((plots ?? []) as { id: string; plant_id: string }[]).flatMap((sp) =>
        closed
          .filter((t) => !done.has(`${sp.id}|${t.code}`))
          .map((t) => ({
            plant_id: sp.plant_id,
            sub_plot_id: sp.id,
            template_code: t.code,
            cycle_start: date,
            done_date: today,
            skipped: true,
            note: "ข้ามอัตโนมัติ (ตั้งวันปลูกย้อนหลัง)",
            created_by: userId,
          })),
      );
      if (rows.length) {
        const { error: skipErr } = await supabase.from("crop_task_logs").insert(rows);
        if (skipErr) return { ok: false, error: thaiDbError(skipErr) };
        skipped = rows.length;
      }
    }
  }

  // Old plots: the calendar follows the latest harvest already on record (deliveries / harvest activities).
  let cuts = 0;
  if (date && opts.fillCuts) {
    const { data: n } = await supabase.rpc("fill_last_cut_from_history", { p_ids: ids });
    cuts = Number(n) || 0;
  }

  refresh();
  revalidatePath("/activities");
  revalidatePath("/plants");
  revalidatePath("/dashboard");
  return { ok: true, saved: data.length, skipped, cuts };
}

/** Owner/Admin: plan (or clear) a new planting for plots that are not planted yet. */
export async function setPlantingPlan(subPlotIds: string[], date: string | null): Promise<ActionResult & { saved?: number }> {
  const { profile } = await requireSession();
  if (profile.role === "staff") return { ok: false, error: "เฉพาะผู้บริหารหรือผู้ดูแลระบบเท่านั้นที่ตั้งแผนปลูกได้" };
  const ids = [...new Set(subPlotIds)].filter(Boolean);
  if (!ids.length) return { ok: false, error: "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง" };
  if (date !== null && !DATE_RE.test(date)) return { ok: false, error: "กรุณาเลือกวันแผนปลูก" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sub_plots")
    .update({ planting_plan_date: date })
    .in("id", ids)
    .is("planting_date", null)
    .select("id");
  if (error) return { ok: false, error: error.code === "42703" || error.code === "PGRST204" ? NOT_READY_34 : thaiDbError(error) };
  if (!data?.length) return { ok: false, error: "แปลงที่เลือกมีวันเพาะปลูกแล้ว (แผนปลูกใช้กับแปลงที่ยังไม่ได้ปลูก)" };
  refresh();
  return { ok: true, saved: data.length };
}

const NOT_READY_34 = "ยังไม่ได้รัน SQL ขั้นที่ 34 (step34-plan-types.sql) ใน Supabase";

export interface TemplateInput {
  /** "" = new template */
  code: string;
  name: string;
  kind: TaskKind;
  applies_to: AppliesTo;
  day_offset: number;
  days_before: number;
  days_after: number;
  active: boolean;
}

const KINDS: TaskKind[] = ["water", "germination", "replant", "weed", "fertilizer", "harvest_check", "stump", "cut", "planting", "other"];

/** Owner: add or edit a calendar task (name, plan type, counted from, day, window). */
export async function saveTaskTemplate(input: TemplateInput): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะผู้บริหารเท่านั้นที่แก้แผนงานได้" };
  const name = input.name.trim();
  if (!name) return { ok: false, error: "กรุณากรอกชื่องาน" };
  if (!KINDS.includes(input.kind)) return { ok: false, error: "ประเภทงานไม่ถูกต้อง" };
  if (!["plant", "cut", "both", "new", "cut_first"].includes(input.applies_to)) return { ok: false, error: "กรุณาเลือกว่านับจากอะไร" };
  for (const n of [input.day_offset, input.days_before, input.days_after])
    if (!Number.isInteger(n) || n < 0 || n > 3650) return { ok: false, error: "จำนวนวันต้องเป็นจำนวนเต็ม 0–3650" };

  const row = {
    name: name.slice(0, 120),
    kind: input.kind,
    applies_to: input.applies_to,
    repeat_after_cut: input.applies_to === "cut" || input.applies_to === "both" || input.applies_to === "cut_first",
    day_offset: input.day_offset,
    days_before: input.days_before,
    days_after: input.days_after,
    active: input.active,
  };
  const supabase = await createClient();
  if (input.code) {
    const { data, error } = await supabase.from("crop_task_templates").update(row).eq("code", input.code).select("code");
    if (error) return { ok: false, error: error.code === "42703" || error.code === "PGRST204" ? NOT_READY_34 : thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
  } else {
    const { data: all } = await supabase.from("crop_task_templates").select("code, sort_order");
    const rows = (all ?? []) as { code: string; sort_order: number }[];
    let n = rows.length + 1;
    while (rows.some((r) => r.code === `U${n}`)) n++;
    const sort = Math.max(0, ...rows.map((r) => Number(r.sort_order))) + 10;
    const { error } = await supabase.from("crop_task_templates").insert({ ...row, code: `U${n}`, sort_order: sort });
    if (error) return { ok: false, error: error.code === "23514" ? NOT_READY_34 : thaiDbError(error) };
  }
  refresh();
  return { ok: true };
}

const NOT_READY_CUT = "ยังไม่ได้รัน SQL ขั้นที่ 17b (step17b-cut-cycle.sql) ใน Supabase";

/** Record (or clear, with null) a harvest cut: the calendar restarts from that date with the repeating tasks. */
export async function recordCut(subPlotIds: string[], date: string | null): Promise<ActionResult & { saved?: number }> {
  await requireSession();
  const ids = [...new Set(subPlotIds)].filter(Boolean);
  if (!ids.length) return { ok: false, error: "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง" };
  if (date !== null && !DATE_RE.test(date)) return { ok: false, error: "กรุณาเลือกวันที่ตัด" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_sub_plot_cut", { p_ids: ids, p_date: date });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: NOT_READY_CUT };
    return { ok: false, error: error.code === "P0001" ? error.message : thaiDbError(error) };
  }
  refresh();
  return { ok: true, saved: Number(data) || 0 };
}

/** Owner: choose which tasks come back after each cut. */
export async function setRepeatAfterCut(code: string, on: boolean): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "เฉพาะผู้บริหารเท่านั้นที่ตั้งค่างานที่วนหลังตัดได้" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("crop_task_templates").update({ repeat_after_cut: on }).eq("code", code).select("code");
  if (!error) await supabase.from("crop_task_templates").update({ applies_to: on ? "both" : "plant" }).eq("code", code).in("applies_to", ["both", "plant"]);
  if (error) return { ok: false, error: error.code === "42703" || error.code === "PGRST204" ? NOT_READY_CUT : thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Step 32: assign tasks to a user + email them
// ---------------------------------------------------------------------------

const NOT_READY_ASSIGN = "ยังไม่ได้รัน SQL ขั้นที่ 32 (step32-task-assign.sql) ใน Supabase";

export interface AssignTasksInput {
  template_code: string;
  sub_plot_ids: string[];
  /** "" = cancel the assignment */
  assignee_id: string;
  note: string;
  notify: boolean;
}

export async function assignTasks(
  input: AssignTasksInput,
): Promise<ActionResult & { saved?: number; emailed?: string; emailError?: string }> {
  const { profile, userId } = await requireSession();
  if (profile.role === "staff") return { ok: false, error: "เฉพาะผู้บริหารหรือผู้ดูแลระบบเท่านั้นที่มอบหมายงานได้" };
  const ids = [...new Set(input.sub_plot_ids)].filter(Boolean);
  if (!ids.length) return { ok: false, error: "กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง" };
  if (ids.length > 500) return { ok: false, error: "เลือกได้ครั้งละไม่เกิน 500 แปลง" };

  const supabase = await createClient();
  // Same schedule the page shows, so cycle / due dates always match what the user saw.
  const data = await loadCropTasks(supabase, { today: todayInBangkok() });
  if (!data.assignReady) return { ok: false, error: NOT_READY_ASSIGN };
  const wanted = new Set(ids);
  const tasks = data.tasks.filter((t) => t.template.code === input.template_code && wanted.has(t.subPlot.id));
  if (!tasks.length) return { ok: false, error: "ไม่พบงานนี้ในรอบปัจจุบันของแปลงที่เลือก" };

  // Cancel
  if (!input.assignee_id) {
    const { error } = await supabase
      .from("crop_task_assignments")
      .delete()
      .eq("template_code", input.template_code)
      .in("sub_plot_id", tasks.map((t) => t.subPlot.id))
      .in("cycle_start", [...new Set(tasks.map((t) => t.cycleStart))]);
    if (error) return { ok: false, error: thaiDbError(error) };
    refresh();
    return { ok: true, saved: tasks.length };
  }

  const { data: assignee } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", input.assignee_id)
    .maybeSingle<{ id: string; full_name: string }>();
  if (!assignee) return { ok: false, error: "ไม่พบผู้ใช้ที่เลือก" };

  const note = input.note.trim().slice(0, 500);
  const rows = tasks.map((t) => ({
    plant_id: t.subPlot.plantId,
    sub_plot_id: t.subPlot.id,
    template_code: t.template.code,
    cycle_start: t.cycleStart,
    assignee_id: assignee.id,
    note,
    assigned_by: userId,
    assigned_at: new Date().toISOString(),
    notified_at: null,
    notify_error: null,
  }));
  const { error } = await supabase
    .from("crop_task_assignments")
    .upsert(rows, { onConflict: "sub_plot_id,template_code,cycle_start" });
  if (error) return { ok: false, error: error.code === "42P01" || error.code === "PGRST205" ? NOT_READY_ASSIGN : thaiDbError(error) };

  let emailed: string | undefined;
  let emailError: string | undefined;
  if (input.notify) {
    const res = await emailAssignee(tasks, assignee, profile.full_name || "ผู้ดูแลระบบ", note);
    if (res.ok) emailed = res.to;
    else emailError = res.error;
    const stamp = res.ok ? { notified_at: new Date().toISOString(), notify_error: null } : { notify_error: res.error.slice(0, 500) };
    await supabase
      .from("crop_task_assignments")
      .update(stamp)
      .eq("template_code", input.template_code)
      .eq("assignee_id", assignee.id)
      .in("sub_plot_id", tasks.map((t) => t.subPlot.id))
      .in("cycle_start", [...new Set(tasks.map((t) => t.cycleStart))]);
  }

  refresh();
  return { ok: true, saved: tasks.length, emailed, emailError };
}

async function emailAssignee(
  tasks: ScheduledTask[],
  assignee: { id: string; full_name: string },
  assignerName: string,
  note: string,
): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  let to = "";
  try {
    const { data } = await createAdminClient().auth.admin.getUserById(assignee.id);
    to = data?.user?.email ?? "";
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "อ่านอีเมลผู้ใช้ไม่ได้" };
  }
  if (!to) return { ok: false, error: "ผู้ใช้นี้ไม่มีอีเมลในระบบ" };

  // Earliest due date first; the email shows the tightest window across the chosen plots.
  const sorted = [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const first = sorted[0];
  const base = await appBaseUrl();
  const res = await sendAssignEmail({
    to,
    assigneeName: assignee.full_name || to,
    assignerName,
    taskName: first.template.name,
    planLabel: PLAN_TYPES.find((p) => p.id === planTypeOf(first.template.kind))?.label,
    dayLabel: `วันที่ ${first.template.dayOffset} ${cycleWord(first.cycleKind)}`,
    dueDate: first.dueDate,
    windowStart: sorted.map((t) => t.windowStart).sort()[0],
    windowEnd: sorted.map((t) => t.windowEnd).sort()[0],
    plots: sorted.map((t) => ({ name: t.subPlot.name, source: t.subPlot.source, areaRai: t.subPlot.areaRai })),
    note,
    url: `${base}/tasks?mine=1`,
  });
  return res.ok ? { ok: true, to } : { ok: false, error: res.error };
}

const NOT_READY_36 = "ยังไม่ได้รัน SQL ขั้นที่ 36 (step36-planted-week-plan.sql) ใน Supabase";

/** Step 36 · Owner/Admin: rai actually planted per sub-plot (null = whole area). */
export async function setPlantedRai(rows: { id: string; planted_rai: number | null }[]): Promise<ActionResult & { saved?: number }> {
  const { profile } = await requireSession();
  if (profile.role === "staff") return { ok: false, error: "เฉพาะผู้บริหารหรือผู้ดูแลระบบเท่านั้นที่แก้พื้นที่ปลูกได้" };
  const list = rows.filter((r) => r.id).slice(0, 500);
  for (const r of list)
    if (r.planted_rai !== null && (!Number.isFinite(r.planted_rai) || r.planted_rai < 0)) return { ok: false, error: "ไร่ที่ปลูกจริงต้องเป็น 0 หรือมากกว่า" };
  const supabase = await createClient();
  let saved = 0;
  for (const r of list) {
    const { data, error } = await supabase
      .from("sub_plots")
      .update({ planted_rai: r.planted_rai === null ? null : Math.round(r.planted_rai * 100) / 100 })
      .eq("id", r.id)
      .select("id");
    if (error) return { ok: false, error: error.code === "42703" || error.code === "PGRST204" ? NOT_READY_36 : thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
    saved++;
  }
  refresh();
  revalidatePath("/plots", "layout");
  return { ok: true, saved };
}
