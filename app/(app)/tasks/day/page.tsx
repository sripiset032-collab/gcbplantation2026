import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireWorkPages } from "@/lib/auth";
import { addDays, loadCropTasks } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { parseDayPlan } from "@/lib/day-plan";
import { dayTasks } from "@/lib/day-plan-tasks";
import { loadPeopleOptions } from "@/lib/task-people";
import { loadLineLink } from "@/lib/delivery-line";
import { lineConfig } from "@/lib/line";
import { serviceKeyStatus } from "@/lib/supabase/admin";
import { DayPlanView } from "@/components/tasks/day-plan-view";

export const metadata: Metadata = { title: "แผนรายวัน" };

/** Step 41: plan one day — calendar tasks of that day + tasks added by hand, one assignee each, one button emails the team. */
export default async function DayPlanPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const [{ date: dateParam }, session, plants] = await Promise.all([searchParams, requireWorkPages(), getPlants()]);
  if (session.profile.role !== "owner" && session.profile.role !== "executive") redirect("/tasks/today");
  const today = todayInBangkok();
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : addDays(today, 1);
  const supabase = await createClient();
  const [data, people, planRes, link] = await Promise.all([
    loadCropTasks(supabase, { today }),
    loadPeopleOptions(supabase),
    supabase.from("crop_day_plans").select("*").eq("plan_date", date).maybeSingle(),
    lineConfig().hasToken && serviceKeyStatus() === "ok" ? loadLineLink().catch(() => null) : null,
  ]);
  return (
    <DayPlanView
      key={date}
      date={date}
      today={today}
      tasks={dayTasks(data.tasks, date, today)}
      subPlots={data.subPlots.map((s) => ({ id: s.id, plantId: s.plantId, name: s.name, source: s.source }))}
      plants={plants.map((p) => ({ id: p.id, name: p.source || p.name }))}
      people={people.map((p) => ({ id: p.id, name: p.name, hasEmail: Boolean(p.email) }))}
      plan={planRes.error ? null : parseDayPlan(planRes.data as Record<string, unknown> | null)}
      ready={!planRes.error}
      lineGroup={link?.groupId ? link.groupName || "กลุ่มที่เชื่อมไว้" : null}
      plotsWithDates={data.subPlots.filter((s) => s.plantingDate || s.planDate).length}
      plotsTotal={data.subPlots.length}
    />
  );
}
