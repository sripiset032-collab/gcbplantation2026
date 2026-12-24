import { thaiDate } from "@/lib/week-plan";

/** Step 41: แผนรายวัน — one plan per date: calendar tasks (assigned per task) + tasks added by hand. */

export interface DayExtra {
  id: string;
  /** step 41b: plan type (PLAN_TYPES id, or step 66: disc3 | disc7 | rotary) */
  plan_type?: string;
  task_name: string;
  plant_id: string;
  /** "" = whole Plant / no particular plot */
  sub_plot_id: string;
  /** first person (kept for older rows) */
  assignee_id: string;
  assignee_name: string;
  /** step 41b: everyone responsible */
  assignee_ids?: string[];
  assignee_names?: string[];
  /** step 41b: "และทีม" / team or contractor, free text */
  team?: string;
  /** step 41b: target quantity, e.g. 25 ตัน */
  qty?: number | null;
  unit?: string;
  note: string;
}

export const QTY_UNITS = ["ตัน", "ไร่", "ชม.", "ครั้ง", "คน"];

/** Everyone on an extra task (new rows: assignee_ids; old rows: assignee_id). */
export const extraPeople = (e: Pick<DayExtra, "assignee_id" | "assignee_ids">): string[] =>
  e.assignee_ids?.length ? e.assignee_ids : e.assignee_id ? [e.assignee_id] : [];

export const extraWho = (e: DayExtra): string =>
  [(e.assignee_names?.length ? e.assignee_names : e.assignee_name ? [e.assignee_name] : []).join(", "), e.team ? `และ${e.team.replace(/^และ/, "")}` : ""]
    .filter(Boolean)
    .join(" ");

export const qtyText = (qty: number | null | undefined, unit: string | undefined): string =>
  qty !== null && qty !== undefined && Number.isFinite(qty) ? `${qty.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ${unit || ""}`.trim() : "";

export interface DayPlanned {
  key: string;
  task_name: string;
  where: string;
  assignee_name: string;
}

export interface DayPlanRow {
  date: string;
  note: string;
  extras: DayExtra[];
  planned: DayPlanned[];
  recipients: { user_id: string; name: string; email: string; tasks: number; ok: boolean; error?: string }[];
  sentAt: string;
}

export interface DayEmailLine {
  name: string;
  where: string;
  detail: string;
}

const DOW = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
export const dayLabel = (iso: string) => `วัน${DOW[new Date(`${iso}T00:00:00Z`).getUTCDay()]}ที่ ${thaiDate(iso)}`;

export function parseDayPlan(r: Record<string, unknown> | null): DayPlanRow | null {
  if (!r) return null;
  return {
    date: String(r.plan_date).slice(0, 10),
    note: String(r.note ?? ""),
    extras: Array.isArray(r.extras) ? (r.extras as DayExtra[]) : [],
    planned: Array.isArray(r.planned) ? (r.planned as DayPlanned[]) : [],
    recipients: Array.isArray(r.recipients) ? (r.recipients as DayPlanRow["recipients"]) : [],
    sentAt: String(r.sent_at ?? ""),
  };
}
