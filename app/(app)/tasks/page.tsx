import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireWorkPages } from "@/lib/auth";
import { addDays, loadCropTasks } from "@/lib/crop-tasks";
import { parseDayPlan } from "@/lib/day-plan";
import { loadDrawCosts, loadGroupCosts } from "@/lib/task-costs";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { TasksView, type AssignablePerson } from "@/components/tasks/tasks-view";
import type { Role } from "@/lib/types";
import { isPM, writablePlantIdsOf } from "@/lib/roles";

export const metadata: Metadata = { title: "ปฏิทินงานแปลง" };

/** Owner/Admin only: everyone who can be assigned a task, with their login email when the service key is set. */
async function loadPeople(supabase: Awaited<ReturnType<typeof createClient>>): Promise<AssignablePerson[]> {
  const { data } = await supabase.from("profiles").select("id, full_name, role, assigned_plant_id");
  const emails = new Map<string, string>();
  if (serviceKeyStatus() === "ok") {
    try {
      const { data: u } = await createAdminClient().auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const x of u?.users ?? []) emails.set(x.id, x.email ?? "");
    } catch {
      // email column just stays empty
    }
  }
  return ((data ?? []) as { id: string; full_name: string; role: Role; assigned_plant_id: string | null }[])
    .map((p) => ({ id: p.id, name: p.full_name || emails.get(p.id) || "ผู้ใช้", role: p.role, plantId: p.assigned_plant_id, email: emails.get(p.id) ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ plant?: string | string[]; mine?: string; view?: string }>;
}) {
  const [{ plant: plantParam, mine, view }, session, plants] = await Promise.all([searchParams, requireWorkPages(), getPlants()]);
  // Step 40: field staff start on the one-tap "งานวันนี้" list
  if ((session.profile.role === "staff" || session.profile.role === "admin") && !view && !mine && !plantParam) redirect("/tasks/today");
  const selectedPlant = resolvePlant(plants, plantParam);
  const supabase = await createClient();
  const { role } = session.profile;
  const canAssign = isPM(role);
  const today = todayInBangkok();
  const [data, people, reportProbe, dayPlanRes] = await Promise.all([
    loadCropTasks(supabase, { today: todayInBangkok(), plantId: selectedPlant?.id ?? null }),
    canAssign ? loadPeople(supabase) : Promise.resolve([] as AssignablePerson[]),
    supabase.from("crop_task_reports").select("id").limit(1),
    // step 41: day plans around now (shown on the month calendar)
    supabase.from("crop_day_plans").select("*").gte("plan_date", addDays(today, -120)).lte("plan_date", addDays(today, 120)),
  ]);
  const dayPlans = dayPlanRes.error ? [] : ((dayPlanRes.data ?? []) as Record<string, unknown>[]).map((r) => parseDayPlan(r)!).filter(Boolean);
  const reportReady = data.ready && !reportProbe.error;

  // Step 35: cost on task cards = bills linked to the reports' activities + fuel drawn on the report day
  const reported = data.tasks.filter((t) => t.report);
  const [groupCostMap, drawCostMap] = reportReady
    ? await Promise.all([
        loadGroupCosts(supabase, reported.map((t) => t.report!.activityGroupId ?? "")),
        loadDrawCosts(supabase, reported.map((t) => ({ subPlotId: t.subPlot.id, date: t.report!.date }))),
      ])
    : [new Map(), new Map()];
  const groupCosts: Record<string, number> = {};
  for (const [k, v] of groupCostMap) groupCosts[k] = v.amount;
  const drawCosts: Record<string, number> = {};
  for (const [k, v] of drawCostMap) drawCosts[k] = v.baht;
  const updatedAt = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(new Date());

  const writablePlantIds =
    writablePlantIdsOf(session.profile, plants);

  return (
    <TasksView
      data={data}
      scopeName={selectedPlant ? selectedPlant.source || selectedPlant.name : "ทุก Source"}
      role={role}
      userId={session.userId}
      writablePlantIds={writablePlantIds}
      people={people}
      initialMine={mine === "1"}
      dayPlans={dayPlans}
      initialView={mine === "1" || view === "list" ? "list" : "calendar"}
      plants={plants.filter((p) => writablePlantIds.includes(p.id)).map((p) => ({ id: p.id, name: p.source || p.name }))}
      reportReady={reportReady}
      groupCosts={groupCosts}
      drawCosts={drawCosts}
      updatedAt={updatedAt}
    />
  );
}
