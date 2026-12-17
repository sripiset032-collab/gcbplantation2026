"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayInBangkok } from "@/lib/format";
import { thaiDbError, type ActionResult } from "@/lib/errors";
import { loadCropTasks, type ScheduledTask, workArea } from "@/lib/crop-tasks";
import { cleanCircles, type WorkCircle } from "@/lib/work-areas";
import { cleanPhotos, type ReportPhoto, type ReportResult } from "@/lib/task-reports";
import { appBaseUrl } from "@/lib/email";
import { notifyTaskReport } from "@/lib/task-report-notify";
import { loadCostOptions } from "@/lib/task-costs";
import { recordTasks } from "@/app/(app)/tasks/actions";
import { saveActivity, type ActivityPlotInput } from "@/app/(app)/activities/actions";

import { cleanCause } from "@/lib/delay-causes";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 33 (step33-task-reports.sql) ใน Supabase";

export interface ReportPlotInput {
  sub_plot_id: string;
  result: ReportResult;
  actual_rai: number | null;
  moved_to: string | null;
  work_areas: WorkCircle[];
  note: string;
  /** step 49: why late / not as planned (DELAY_CAUSES) */
  delay_cause?: string;
}

export interface ReportExtraInput {
  task_name: string;
  /** "" = no particular plot (uses plant_id) */
  sub_plot_id: string;
  plant_id: string;
  time_range: string;
  workers: number | null;
  note: string;
  photos: ReportPhoto[];
}

export interface TaskReportInput {
  report_date: string;
  /** "" when the report has only work outside the plan */
  template_code: string;
  plots: ReportPlotInput[];
  time_range: string;
  workers: number | null;
  /** calendar fields (same as the normal record form) */
  hours: string;
  answer: "" | "yes" | "no";
  amount_kg: string;
  stem_diameter_cm: string;
  stem_height_cm: string;
  stems_per_clump: string;
  note: string;
  photos: ReportPhoto[];
  extras: ReportExtraInput[];
  /** step 35: bills from บันทึกค่าใช้จ่าย to link to the activity (no re-entry of money) */
  expense_ids?: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Step 35: bills + fuel draws the report form offers for linking (loaded when the form opens). */
export async function getReportCostOptions(input: { sub_plot_ids: string[]; date: string }) {
  await requireSession();
  if (!DATE_RE.test(input.date)) return { ok: false as const, error: "วันที่ไม่ถูกต้อง" };
  const supabase = await createClient();
  const ids = input.sub_plot_ids.slice(0, 200);
  const { data: sps } = ids.length ? await supabase.from("sub_plots").select("id, plant_id").in("id", ids) : { data: [] };
  const plantIds = [...new Set(((sps ?? []) as { plant_id: string }[]).map((s) => s.plant_id))];
  const r = await loadCostOptions(supabase, { plantIds, subPlotIds: ids, date: input.date });
  if (!r.ok) return { ok: false as const, error: "โหลดรายการค่าใช้จ่ายไม่สำเร็จ" };
  return { ok: true as const, linksReady: r.linksReady, bills: r.bills, draws: r.draws };
}

export async function submitTaskReport(
  input: TaskReportInput,
): Promise<ActionResult & { message?: string; reportUrl?: string }> {
  const { userId } = await requireSession();
  const date = input.report_date;
  if (!DATE_RE.test(date)) return { ok: false, error: "กรุณาเลือกวันที่ทำงาน" };
  if (date > todayInBangkok()) return { ok: false, error: "วันที่ทำงานต้องไม่เกินวันนี้" };
  const extras = input.extras.filter((e) => e.task_name.trim());
  if (!input.plots.length && !extras.length) return { ok: false, error: "ยังไม่มีงานให้รายงาน" };
  if (input.workers !== null && (!Number.isInteger(input.workers) || input.workers < 0 || input.workers > 999))
    return { ok: false, error: "จำนวนคนไม่ถูกต้อง" };
  for (const p of input.plots) {
    if ((p.result === "moved" || p.result === "partial") && p.moved_to && (!DATE_RE.test(p.moved_to) || p.moved_to <= date))
      return { ok: false, error: "วันที่ยกไปต้องหลังวันที่ทำงาน" };
    if (p.result === "moved" && !p.moved_to) return { ok: false, error: "กรุณาเลือกวันที่ยกไป" };
    if (p.result !== "done" && p.delay_cause !== undefined && !cleanCause(p.delay_cause)) return { ok: false, error: "กรุณาเลือกว่าติดปัญหาอะไร (สาเหตุที่ล่าช้า / ไม่ได้ตามแผน)" };
    if (p.actual_rai !== null && (!Number.isFinite(p.actual_rai) || p.actual_rai < 0)) return { ok: false, error: "ไร่ที่ทำจริงไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const probe = await supabase.from("crop_task_reports").select("id").limit(1);
  if (probe.error) return { ok: false, error: NOT_READY };

  const warnings: string[] = [];
  const photos = cleanPhotos(input.photos);
  const rows: Record<string, unknown>[] = [];
  let tasks: ScheduledTask[] = [];

  if (input.plots.length) {
    const data = await loadCropTasks(supabase, { today: date });
    const byPlot = new Map(data.tasks.filter((t) => t.template.code === input.template_code).map((t) => [t.subPlot.id, t]));
    tasks = input.plots.map((p) => byPlot.get(p.sub_plot_id)).filter(Boolean) as ScheduledTask[];
    if (tasks.length !== input.plots.length) return { ok: false, error: "บางแปลงไม่มีงานนี้ในรอบปัจจุบันแล้ว กรุณาปิดหน้าต่างแล้วลองใหม่" };
    const tpl = tasks[0].template;

    // 1) calendar: done / partial = recorded, skipped = ข้าม, moved = stays open
    const doneIds = input.plots.filter((p) => p.result === "done" || p.result === "partial").map((p) => p.sub_plot_id);
    const skipIds = input.plots.filter((p) => p.result === "skipped").map((p) => p.sub_plot_id);
    const base = {
      template_code: tpl.code,
      done_date: date,
      hours: input.hours,
      answer: input.answer,
      amount_kg: input.amount_kg,
      stem_diameter_cm: input.stem_diameter_cm,
      stem_height_cm: input.stem_height_cm,
      stems_per_clump: input.stems_per_clump,
      note: input.note,
    };
    if (doneIds.length) {
      const r = await recordTasks({ ...base, sub_plot_ids: doneIds });
      if (!r.ok) return { ok: false, error: r.error };
      if (r.note) warnings.push(r.note);
      // Step 36: planting reported with fewer rai than the plot = planted area (เหลือปลูกเพิ่ม)
      if (tpl.kind === "planting") {
        try {
          const admin = createAdminClient();
          for (const p of input.plots.filter((x) => doneIds.includes(x.sub_plot_id))) {
            const area = byPlot.get(p.sub_plot_id)!.subPlot.areaRai;
            const planted = p.actual_rai !== null && area && p.actual_rai < area - 0.01 ? round2(p.actual_rai) : null;
            await admin.from("sub_plots").update({ planted_rai: planted }).eq("id", p.sub_plot_id);
          }
        } catch {
          // column missing before step-36 SQL: the planting date is still set
        }
      }
    }
    if (skipIds.length) {
      const r = await recordTasks({ ...base, sub_plot_ids: skipIds, skip: true });
      if (!r.ok) return { ok: false, error: r.error };
    }

    // 2) activities (one per Plant) so the drawn circles show on the map's "งานที่ทำ" layer
    // A cut becomes a harvest activity through its delivery (step 24b), so it is not added here twice.
    const worked = tpl.kind === "cut" ? [] : input.plots.filter((p) => p.result === "done" || p.result === "partial");
    const groupByPlot = new Map<string, string>();
    const billPlant = new Map<string, string>();
    const wantBills = [...new Set((input.expense_ids ?? []).filter((x) => typeof x === "string"))].slice(0, 100);
    if (wantBills.length) {
      const { data: ex } = await supabase.from("expenses").select("id, plant_id").in("id", wantBills);
      for (const e of (ex ?? []) as { id: string; plant_id: string }[]) billPlant.set(e.id, e.plant_id);
    }
    if (wantBills.length && !worked.length) warnings.push("ไม่ได้ผูกบิล เพราะงานนี้ไม่ได้สร้างกิจกรรม (งานตัดผูกบิลที่ใบส่งมอบ/หน้ากิจกรรม)");
    for (const plantId of [...new Set(worked.map((p) => byPlot.get(p.sub_plot_id)!.subPlot.plantId))]) {
      const mine = worked.filter((p) => byPlot.get(p.sub_plot_id)!.subPlot.plantId === plantId);
      const plots: ActivityPlotInput[] = mine.map((p) => {
        const area = workArea(byPlot.get(p.sub_plot_id)!.subPlot);
        const actual = p.actual_rai ?? (p.result === "done" ? area : null);
        const circles = cleanCircles(p.work_areas);
        return {
          sub_plot_id: p.sub_plot_id,
          plan_rai: area || null,
          actual_rai: actual,
          plan_percent: 100,
          actual_percent: area && actual !== null ? Math.min(100, round2((actual / area) * 100)) : p.result === "done" ? 100 : 50,
          tons: null,
          ...(circles.length ? { work_areas: circles } : {}),
        };
      });
      const res = await saveActivity({
        group_id: null,
        legacy_id: null,
        plant_id: plantId,
        stage_index: tpl.kind === "replant" || tpl.kind === "planting" ? 1 : 2,
        task_name: tpl.name,
        plan_date: tasks.find((t) => t.subPlot.plantId === plantId)!.dueDate,
        actual_date: date,
        status: mine.some((p) => p.result === "partial") ? "กำลังดำเนินการ" : "เสร็จสิ้น",
        photo_url: photos[0]?.url ?? null,
        plots,
        ...(wantBills.length ? { expense_ids: wantBills.filter((id) => billPlant.get(id) === plantId) } : {}),
        details: {
          responsible_name: "",
          contractor: "",
          plan_end_date: null,
          actual_end_date: date,
          labor_count: input.workers,
          labor_hours: null,
          machine_name: "",
          machine_hours: null,
          fuel_liters: null,
          water_m3: null,
          pump_hours: tpl.kind === "water" && input.hours.trim() ? Number(input.hours) || null : null,
          fertilizer_type: "",
          fertilizer_kg: tpl.kind === "fertilizer" && input.amount_kg.trim() ? Number(input.amount_kg) || null : null,
          result_note: `รายงานจากปฏิทินงาน${input.time_range ? ` · ${input.time_range}` : ""}${input.note ? ` · ${input.note}` : ""}`.slice(0, 500),
          issue_note: "",
          evidence: photos.slice(0, 20).map((ph) => ({ stage: ph.stage === "other" ? "doc" : ph.stage, url: ph.url })),
          status_hold: "",
        },
      });
      const gid = res.ok ? res.groupId : res.groupId;
      if (gid) for (const p of mine) groupByPlot.set(p.sub_plot_id, gid);
      if (!res.ok) warnings.push(res.groupId ? res.error : `ยังไม่ได้เพิ่มในหน้ากิจกรรม: ${res.error}`);
    }

    // 3) the report rows
    for (const p of input.plots) {
      const t = byPlot.get(p.sub_plot_id)!;
      rows.push({
        report_date: date,
        kind: "plan",
        plant_id: t.subPlot.plantId,
        sub_plot_id: t.subPlot.id,
        template_code: tpl.code,
        cycle_start: t.cycleStart,
        task_name: tpl.name,
        result: p.result,
        plan_rai: workArea(t.subPlot) || null,
        actual_rai: p.result === "moved" || p.result === "skipped" ? 0 : p.actual_rai ?? (p.result === "done" ? workArea(t.subPlot) : null),
        moved_to: p.result === "moved" || p.result === "partial" ? p.moved_to || null : null,
        time_range: input.time_range.trim().slice(0, 60),
        workers: input.workers,
        hours: tpl.kind === "water" && input.hours.trim() ? Number(input.hours) || null : null,
        work_areas: p.work_areas.length ? cleanCircles(p.work_areas) : null,
        photos,
        note: [p.note.trim(), input.note.trim()].filter(Boolean).join(" · ").slice(0, 500),
        ...(p.result !== "done" && cleanCause(p.delay_cause) ? { delay_cause: cleanCause(p.delay_cause) } : {}),
        activity_group_id: groupByPlot.get(p.sub_plot_id) ?? null,
        reported_by: userId,
      });
    }
    await supabase
      .from("crop_task_reports")
      .delete()
      .eq("kind", "plan")
      .eq("report_date", date)
      .eq("template_code", tpl.code)
      .in("sub_plot_id", input.plots.map((p) => p.sub_plot_id));
  }

  for (const e of extras) {
    rows.push({
      report_date: date,
      kind: "extra",
      plant_id: e.plant_id,
      sub_plot_id: e.sub_plot_id || null,
      task_name: e.task_name.trim().slice(0, 200),
      result: "done",
      time_range: e.time_range.trim().slice(0, 60),
      workers: e.workers,
      photos: cleanPhotos(e.photos),
      note: e.note.trim().slice(0, 500),
      reported_by: userId,
    });
  }
  if (extras.some((e) => !e.plant_id)) return { ok: false, error: "กรุณาเลือกแปลงหรือพื้นที่ของงานนอกแผน" };

  let { error } = await supabase.from("crop_task_reports").insert(rows);
  if (error && (error.code === "42703" || error.code === "PGRST204") && rows.some((r) => "delay_cause" in r)) {
    // step 49 SQL not run yet: keep the cause in the note
    for (const r of rows as Record<string, unknown>[])
      if (r.delay_cause) {
        r.note = [`สาเหตุ: ${r.delay_cause}`, r.note].filter(Boolean).join(" · ").slice(0, 500);
        delete r.delay_cause;
      }
    ({ error } = await supabase.from("crop_task_reports").insert(rows));
  }
  if (error) {
    if (error.code === "42501") return { ok: false, error: "คุณรายงานได้เฉพาะแปลงใน Plant ที่ได้รับมอบหมายเท่านั้น" };
    return { ok: false, error: thaiDbError(error) };
  }

  // 4) tell the people who assigned the work (email) and the LINE group
  const base = await appBaseUrl();
  const reportUrl = `${base}/report/tasks?date=${date}`;
  let notified = "";
  try {
    const n = await notifyTaskReport(createAdminClient(), { date, reporterId: userId, tasks, rows, reportUrl });
    notified = n.summary;
    warnings.push(...n.warnings);
  } catch (e) {
    warnings.push(`แจ้งเตือนไม่สำเร็จ: ${e instanceof Error ? e.message : ""}`);
  }

  revalidatePath("/tasks");
  revalidatePath("/tasks/today");
  revalidatePath("/report/tasks");
  revalidatePath("/map");
  const parts = [`ส่งรายงานแล้ว ${rows.length} รายการ`, notified, ...warnings].filter(Boolean);
  return { ok: true, message: parts.join(" · "), reportUrl };
}

export async function deleteTaskReport(id: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("crop_task_reports").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: "ไม่มีสิทธิ์ลบรายการนี้" };
  revalidatePath("/report/tasks");
  revalidatePath("/tasks/today");
  revalidatePath("/tasks/day");
  revalidatePath("/tasks");
  return { ok: true };
}
