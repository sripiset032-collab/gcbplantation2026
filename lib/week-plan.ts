import { addDays, PLAN_TYPES, planTypeOf, workArea, type ScheduledTask } from "@/lib/crop-tasks";

/** Step 36: weekly plan sent to the people responsible, and their replies (ตามแผนไหม + เพิ่มเติม). */

export type ReplyStatus = "on_plan" | "partly" | "off_plan";
export const REPLY_LABEL: Record<ReplyStatus, string> = { on_plan: "ตามแผน", partly: "ตามแผนบางส่วน", off_plan: "ไม่ตามแผน" };

export interface WeekPlanRow {
  id: string;
  weekStart: string;
  plantId: string | null;
  note: string;
  recipients: { user_id: string; name: string; email: string; tasks: number; ok: boolean; error?: string }[];
  sentBy: string | null;
  sentByName: string;
  sentAt: string;
}

export interface WeekReplyRow {
  id: string;
  weekStart: string;
  userId: string;
  userName: string;
  status: ReplyStatus;
  note: string;
  createdAt: string;
}

const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const mondayOf = (iso: string) => addDays(iso, -((dow(iso) + 6) % 7));

/** Tasks of the week: window touches the week, or still open from before (overdue). */
export function weekTasks(tasks: ScheduledTask[], weekStart: string): ScheduledTask[] {
  const end = addDays(weekStart, 6);
  return tasks.filter((t) => t.windowStart <= end && (t.windowEnd >= weekStart || (t.status === "overdue" && t.windowEnd < weekStart)));
}

export interface WeekGroup {
  key: string;
  taskName: string;
  planLabel: string;
  plots: string[];
  area: number;
  windowStart: string;
  windowEnd: string;
  dueDate: string;
  done: number;
  reported: number;
  overdue: boolean;
  tasks: ScheduledTask[];
}

/** Same template + due date in one line. */
export function weekGroups(tasks: ScheduledTask[]): WeekGroup[] {
  const m = new Map<string, ScheduledTask[]>();
  for (const t of tasks) m.set(`${t.template.code}|${t.dueDate}`, [...(m.get(`${t.template.code}|${t.dueDate}`) ?? []), t]);
  return [...m.entries()]
    .map(([key, list]) => ({
      key,
      taskName: list[0].template.name,
      planLabel: PLAN_TYPES.find((p) => p.id === planTypeOf(list[0].template.kind))?.label ?? "",
      plots: list.map((t) => t.subPlot.name),
      area: list.reduce((s, t) => s + workArea(t.subPlot), 0),
      windowStart: list[0].windowStart,
      windowEnd: list[0].windowEnd,
      dueDate: list[0].dueDate,
      done: list.filter((t) => t.status === "done").length,
      reported: list.filter((t) => t.report).length,
      overdue: list.some((t) => t.status === "overdue"),
      tasks: list,
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function thaiDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

export const weekLabel = (start: string) => `${thaiDate(start)} – ${thaiDate(addDays(start, 6))}`;

