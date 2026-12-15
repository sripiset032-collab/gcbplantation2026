import type { ScheduledTask } from "@/lib/crop-tasks";

/** Open calendar tasks that can be done on `date` (window covers it; late tasks count on today and later). */
export function dayTasks(tasks: ScheduledTask[], date: string, today: string): ScheduledTask[] {
  return tasks.filter(
    (t) => t.status !== "done" && t.windowStart <= date && (t.windowEnd >= date || (t.status === "overdue" && date >= today)),
  );
}
