"use server";

import { cleanCause } from "@/lib/delay-causes";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { todayInBangkok } from "@/lib/format";
import { thaiDbError, type ActionResult } from "@/lib/errors";
import { loadCropTasks, workArea, type ScheduledTask } from "@/lib/crop-tasks";
import { appBaseUrl, sendEmail } from "@/lib/email";
import { dayLabel, extraPeople, extraWho, QTY_UNITS, qtyText, type DayEmailLine, type DayExtra } from "@/lib/day-plan";
import { lineConfig, pushLine } from "@/lib/line";
import { loadLineLink } from "@/lib/delivery-line";
import { dayEmailHtml, dayEmailSubject } from "@/lib/day-plan-email";
import { dayTasks } from "@/lib/day-plan-tasks";
import { dayLineRows, dayPlanLineMessage, loadPlaceNames } from "@/lib/day-plan-line";
import { isPM, PM_ONLY_ERROR } from "@/lib/roles";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOT_READY = "ยังไม่ได้รัน SQL ขั้นที่ 41 (step41-day-plan.sql) ใน Supabase";
const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

export interface DayPlanInput {
  date: string;
  note: string;
  /** calendar task key (subPlotId|templateCode) → assignee id ("" = nobody) */
  assign: { key: string; assignee_id: string }[];
  extras: Omit<DayExtra, "assignee_name" | "assignee_names">[];
  /** false = no email */
  send: boolean;
  /** step 61: post the plan to the linked LINE group */
  line: boolean;
}

/** Owner/Admin: save the plan of one day and email each person their list (one email per person). */
export async function saveDayPlan(input: DayPlanInput): Promise<ActionResult & { sent?: number; failed?: string[]; unassigned?: number; lineNote?: string; lineError?: string }> {
  const { profile, userId } = await requireSession();
  if (!isPM(profile.role)) return { ok: false, error: PM_ONLY_ERROR };
  if (!DATE_RE.test(input.date)) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
  const today = todayInBangkok();
  const supabase = await createClient();
  const probe = await supabase.from("crop_day_plans").select("plan_date").limit(1);
  if (probe.error) return { ok: false, error: probe.error.code === "42P01" || probe.error.code === "PGRST205" ? NOT_READY : thaiDbError(probe.error) };

  const extras = input.extras
    .map((e) => {
      const people = [...new Set(extraPeople(e))].slice(0, 20);
      return {
        ...e,
        task_name: e.task_name.trim().slice(0, 120),
        note: e.note.trim().slice(0, 300),
        team: (e.team ?? "").trim().slice(0, 120),
        unit: QTY_UNITS.includes(e.unit ?? "") ? e.unit : "",
        qty: e.qty === null || e.qty === undefined || !Number.isFinite(Number(e.qty)) ? null : Math.max(0, Number(e.qty)),
        assignee_ids: people,
        assignee_id: people[0] ?? "",
      };
    })
    .filter((e) => e.task_name);
  if (extras.some((e) => !e.plant_id)) return { ok: false, error: "งานที่มอบหมายต้องเลือก Plant" };

  // 1) assignments of the calendar tasks
  const data = await loadCropTasks(supabase, { today });
  const tasks = dayTasks(data.tasks, input.date, today);
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const wanted = new Map(input.assign.filter((a) => byKey.has(a.key)).map((a) => [a.key, a.assignee_id]));
  const ids = [...new Set([...wanted.values(), ...extras.flatMap((e) => e.assignee_ids)].filter(Boolean))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of (profs ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name || "ผู้ใช้");
  }
  if (ids.some((id) => !names.has(id))) return { ok: false, error: "ไม่พบผู้ใช้บางคนที่เลือก" };

  const now = new Date().toISOString();
  const upserts = [...wanted.entries()]
    .filter(([key, who]) => who && byKey.get(key)!.assignment?.assigneeId !== who)
    .map(([key, who]) => {
      const t = byKey.get(key)!;
      return {
        plant_id: t.subPlot.plantId,
        sub_plot_id: t.subPlot.id,
        template_code: t.template.code,
        cycle_start: t.cycleStart,
        assignee_id: who,
        note: "",
        assigned_by: userId,
        assigned_at: now,
        notified_at: input.send ? now : null,
        notify_error: null,
      };
    });
  if (upserts.length) {
    const { error } = await supabase.from("crop_task_assignments").upsert(upserts, { onConflict: "sub_plot_id,template_code,cycle_start" });
    if (error) return { ok: false, error: thaiDbError(error) };
  }
  for (const [key, who] of wanted) {
    const t = byKey.get(key)!;
    if (!who && t.assignment)
      await supabase.from("crop_task_assignments").delete().eq("id", t.assignment.id);
  }

  // 2) who gets what
  const lists = new Map<string, DayEmailLine[]>();
  const push = (id: string, l: DayEmailLine) => lists.set(id, [...(lists.get(id) ?? []), l]);
  const plotName = new Map(data.subPlots.map((s) => [s.id, `${s.source} · ${s.name}`]));
  const { data: plantRows } = await supabase.from("plants").select("id, name, source");
  const plantName = new Map(((plantRows ?? []) as { id: string; name: string; source?: string | null }[]).map((p) => [p.id, p.source || p.name]));
  const groups = new Map<string, ScheduledTask[]>();
  let unassigned = 0;
  for (const t of tasks) {
    const who = wanted.has(t.key) ? wanted.get(t.key)! : t.assignment?.assigneeId ?? "";
    if (!who) {
      unassigned++;
      continue;
    }
    const k = `${who}|${t.template.code}|${t.subPlot.source}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const [k, list] of groups) {
    const t = list[0];
    push(k.split("|")[0], {
      name: t.template.name,
      where: `${t.subPlot.source} · ${list.map((x) => x.subPlot.name).join(", ")}`,
      detail: `${rai(list.reduce((s, x) => s + workArea(x.subPlot), 0))} ไร่${t.status === "overdue" ? " · เลยกำหนดแล้ว" : ""}`,
    });
  }
  const savedExtras: DayExtra[] = extras.map((e) => ({
    ...e,
    assignee_name: e.assignee_id ? names.get(e.assignee_id)! : "",
    assignee_names: e.assignee_ids.map((id) => names.get(id)!),
  }));
  for (const e of savedExtras) {
    const where = e.sub_plot_id ? plotName.get(e.sub_plot_id) ?? plantName.get(e.plant_id) ?? "" : plantName.get(e.plant_id) ?? "";
    const detail = [qtyText(e.qty, e.unit), extraWho(e) ? `ผู้รับผิดชอบ: ${extraWho(e)}` : "", e.note].filter(Boolean).join(" · ");
    if (!e.assignee_ids?.length) {
      unassigned++;
      continue;
    }
    for (const id of e.assignee_ids) push(id, { name: e.task_name, where, detail });
  }

  // 3) emails
  const recipients: { user_id: string; name: string; email: string; tasks: number; ok: boolean; error?: string }[] = [];
  const note = input.note.trim().slice(0, 1000);
  if (input.send) {
    if (!lists.size) return { ok: false, error: "ยังไม่ได้เลือกผู้รับผิดชอบของงานไหนเลย" };
    if (serviceKeyStatus() !== "ok") return { ok: false, error: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel จึงหาอีเมลผู้รับไม่ได้" };
    const admin = createAdminClient();
    const base = await appBaseUrl();
    for (const [id, lines] of lists) {
      let email = "";
      try {
        const { data: u } = await admin.auth.admin.getUserById(id);
        email = u?.user?.email ?? "";
      } catch {
        email = "";
      }
      const name = names.get(id) ?? "ผู้ใช้";
      if (!email) {
        recipients.push({ user_id: id, name, email: "", tasks: lines.length, ok: false, error: "ไม่มีอีเมล" });
        continue;
      }
      if (recipients.length) await new Promise((r) => setTimeout(r, 600)); // Resend: ~2 emails per second
      const res = await sendEmail({
        to: [email],
        subject: dayEmailSubject(input.date, lines.length),
        html: dayEmailHtml({ name, senderName: profile.full_name || "ผู้ดูแลระบบ", date: input.date, lines, note, url: `${base}/tasks/today` }),
        text: `แผนงาน${dayLabel(input.date)}\n${lines.map((l, n) => `${n + 1}. ${l.name} · ${l.where}`).join("\n")}\nเปิดดู/รายงานผล: ${base}/tasks/today`,
      });
      recipients.push({ user_id: id, name, email, tasks: lines.length, ok: res.ok, ...(res.ok ? {} : { error: res.error.slice(0, 200) }) });
    }
  }

  const { data: prev } = await supabase.from("crop_day_plans").select("recipients").eq("plan_date", input.date).maybeSingle<{ recipients: unknown }>();
  const { error } = await supabase.from("crop_day_plans").upsert(
    {
      plan_date: input.date,
      note,
      extras: savedExtras,
      planned: tasks
        .filter((t) => (wanted.has(t.key) ? wanted.get(t.key) : t.assignment?.assigneeId) && wanted.has(t.key))
        .map((t) => ({
          key: t.key,
          task_name: t.template.name,
          where: `${t.subPlot.source} · ${t.subPlot.name}`,
          assignee_name: names.get(wanted.get(t.key)!) ?? t.assignment?.assigneeName ?? "",
        })),
      recipients: input.send ? recipients : Array.isArray(prev?.recipients) ? prev!.recipients : [],
      sent_by: userId,
      sent_at: now,
    },
    { onConflict: "plan_date" },
  );
  if (error) return { ok: false, error: thaiDbError(error) };

  // 4) LINE group: one card with the whole day's plan, only after the plan is stored
  let lineNote = "";
  let lineError = "";
  if (input.line) {
    try {
      const link = lineConfig().hasToken && serviceKeyStatus() === "ok" ? await loadLineLink() : null;
      if (!link?.groupId) lineError = "ยังไม่ได้เชื่อมกลุ่ม LINE (ตั้งค่า & ทดสอบอีเมล → แจ้งเตือนเข้ากลุ่ม LINE)";
      else {
        const current = tasks.map((t) => {
          if (!wanted.has(t.key)) return t;
          const who = wanted.get(t.key)!;
          return { ...t, assignment: who ? { ...t.assignment, assigneeId: who, assigneeName: names.get(who) ?? "" } : null } as ScheduledTask;
        });
        const { rows, unassigned: free } = dayLineRows({ extras: savedExtras }, current, await loadPlaceNames(supabase, data.subPlots));
        if (!rows.length) lineError = "ยังไม่มีงานในแผนให้ส่ง";
        else {
          const r = await pushLine(link.groupId, [dayPlanLineMessage({ date: input.date, today, rows, unassigned: free, note, baseUrl: await appBaseUrl() })]);
          if (r.ok) lineNote = "ส่งเข้ากลุ่ม LINE แล้ว";
          else lineError = r.error;
        }
      }
    } catch {
      lineError = "ส่ง LINE ไม่สำเร็จ กรุณาลองใหม่";
    }
  }
  revalidatePath("/tasks/day");
  revalidatePath("/tasks/today");
  revalidatePath("/tasks");
  return { ok: true, sent: recipients.filter((r) => r.ok).length, failed: recipients.filter((r) => !r.ok).map((r) => `${r.name} (${r.error})`), unassigned, lineNote, lineError };
}

export interface DayExtraReportInput {
  date: string;
  extra_id: string;
  result: "done" | "partial" | "moved" | "skipped";
  actual_qty: number | null;
  moved_to: string | null;
  note: string;
  /** step 49 */
  delay_cause?: string;
}

/** Step 41b: the person responsible answers a task of the day plan (เสร็จ / บางส่วน / ไม่ได้ทำ) → daily PDF. */
export async function reportDayExtra(input: DayExtraReportInput): Promise<ActionResult> {
  const { userId } = await requireSession();
  if (!DATE_RE.test(input.date) || input.date > todayInBangkok()) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
  if (!["done", "partial", "moved", "skipped"].includes(input.result)) return { ok: false, error: "ผลงานไม่ถูกต้อง" };
  if (input.result === "moved" && (!input.moved_to || !DATE_RE.test(input.moved_to) || input.moved_to <= input.date))
    return { ok: false, error: "กรุณาเลือกวันที่จะทำแทน (หลังวันนี้)" };
  if (input.actual_qty !== null && (!Number.isFinite(input.actual_qty) || input.actual_qty < 0)) return { ok: false, error: "จำนวนที่ทำได้ไม่ถูกต้อง" };
  const supabase = await createClient();
  const { data: planRow, error: pErr } = await supabase.from("crop_day_plans").select("extras").eq("plan_date", input.date).maybeSingle<{ extras: DayExtra[] }>();
  if (pErr) return { ok: false, error: NOT_READY };
  const e = (planRow?.extras ?? []).find((x) => x.id === input.extra_id);
  if (!e) return { ok: false, error: "ไม่พบงานนี้ในแผนรายวันแล้ว กรุณารีเฟรชหน้า" };

  const done = input.result === "done";
  const actual = input.result === "moved" || input.result === "skipped" ? 0 : input.actual_qty ?? (done ? e.qty ?? null : null);
  const isRai = e.unit === "ไร่";
  const row = {
    report_date: input.date,
    kind: "extra",
    plant_id: e.plant_id,
    sub_plot_id: e.sub_plot_id || null,
    template_code: null,
    cycle_start: null,
    task_name: e.task_name,
    result: input.result,
    plan_rai: isRai ? e.qty ?? null : null,
    actual_rai: isRai ? actual : null,
    moved_to: input.result === "moved" || input.result === "partial" ? input.moved_to || null : null,
    note: input.note.trim().slice(0, 500),
    day_extra_id: e.id,
    plan_qty: e.qty ?? null,
    actual_qty: actual,
    qty_unit: e.unit ?? "",
    reported_by: userId,
  } as Record<string, unknown>;
  if (input.result !== "done" && cleanCause(input.delay_cause)) row.delay_cause = cleanCause(input.delay_cause);
  if (input.result !== "done" && input.delay_cause !== undefined && !cleanCause(input.delay_cause))
    return { ok: false, error: "กรุณาเลือกว่าติดปัญหาอะไร (สาเหตุที่ล่าช้า / ไม่ได้ตามแผน)" };
  await supabase.from("crop_task_reports").delete().eq("report_date", input.date).eq("day_extra_id", e.id);
  let { error } = await supabase.from("crop_task_reports").insert(row);
  if (error && (error.code === "42703" || error.code === "PGRST204") && row.delay_cause) {
    row.note = [`สาเหตุ: ${row.delay_cause}`, row.note].filter(Boolean).join(" · ").slice(0, 500);
    delete row.delay_cause;
    ({ error } = await supabase.from("crop_task_reports").insert(row));
  }
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") return { ok: false, error: NOT_READY };
    if (error.code === "42501") return { ok: false, error: "คุณบันทึกได้เฉพาะแปลงใน Plant ที่ได้รับมอบหมายเท่านั้น" };
    return { ok: false, error: thaiDbError(error) };
  }
  revalidatePath("/tasks/today");
  revalidatePath("/report/tasks");
  return { ok: true };
}
