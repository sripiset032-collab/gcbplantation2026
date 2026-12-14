import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { loadCropTasks } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { mondayOf, type ReplyStatus, type WeekPlanRow, type WeekReplyRow } from "@/lib/week-plan";
import { WeekPlanView } from "@/components/tasks/week-plan-view";

export const metadata: Metadata = { title: "แผนงานสัปดาห์" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function WeekPlanPage({ searchParams }: { searchParams: Promise<{ plant?: string | string[]; start?: string }> }) {
  const [{ plant: plantParam, start }, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const selected = resolvePlant(plants, plantParam);
  const today = todayInBangkok();
  const week = mondayOf(start && DATE_RE.test(start) ? start : today);
  const supabase = await createClient();
  const [data, planRes, replyRes, reportProbe] = await Promise.all([
    loadCropTasks(supabase, { today, plantId: selected?.id ?? null }),
    supabase.from("crop_week_plans").select("*").eq("week_start", week).order("sent_at", { ascending: false }),
    supabase.from("crop_week_replies").select("*").eq("week_start", week).order("created_at", { ascending: false }),
    supabase.from("crop_task_reports").select("id").limit(1),
  ]);
  const ready = !planRes.error && !replyRes.error;
  const ids = [
    ...new Set([
      ...((planRes.data ?? []) as { sent_by: string | null }[]).map((p) => p.sent_by),
      ...((replyRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id),
    ]),
  ].filter(Boolean) as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of (profs ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name);
  }
  const plans: WeekPlanRow[] = ((planRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    weekStart: String(r.week_start).slice(0, 10),
    plantId: (r.plant_id as string | null) ?? null,
    note: String(r.note ?? ""),
    recipients: Array.isArray(r.recipients) ? (r.recipients as WeekPlanRow["recipients"]) : [],
    sentBy: (r.sent_by as string | null) ?? null,
    sentByName: names.get(String(r.sent_by)) ?? "",
    sentAt: String(r.sent_at ?? ""),
  }));
  const replies: WeekReplyRow[] = ((replyRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    weekStart: String(r.week_start).slice(0, 10),
    userId: String(r.user_id),
    userName: names.get(String(r.user_id)) || "ผู้ใช้",
    status: (r.status as ReplyStatus) ?? "on_plan",
    note: String(r.note ?? ""),
    createdAt: String(r.created_at ?? ""),
  }));
  const { role, assigned_plant_id } = session.profile;
  const writablePlantIds = role === "staff" && assigned_plant_id ? [assigned_plant_id] : plants.map((p) => p.id);

  return (
    <WeekPlanView
      data={data}
      week={week}
      today={today}
      role={role}
      userId={session.userId}
      ready={ready}
      reportReady={data.ready && !reportProbe.error}
      plans={plans}
      replies={replies}
      plantId={selected?.id ?? null}
      scopeName={selected ? selected.source || selected.name : "ทุก Source"}
      writablePlantIds={writablePlantIds}
      plants={plants.filter((p) => writablePlantIds.includes(p.id)).map((p) => ({ id: p.id, name: p.source || p.name }))}
    />
  );
}
