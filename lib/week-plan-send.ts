import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCropTasks } from "@/lib/crop-tasks";
import { sendEmail } from "@/lib/email";
import { mondayOf, weekGroups, weekLabel, weekTasks } from "@/lib/week-plan";
import { weekEmailHtml, weekEmailSubject } from "@/lib/week-plan-email";

export type WeekRecipient = { user_id: string; name: string; email: string; tasks: number; ok: boolean; error?: string };

/**
 * Emails each assignee their open tasks of the week (one email per person).
 * Used by the "ส่งแผนสัปดาห์" button and, from step 40, by the Monday morning cron.
 * `db` reads the schedule; `admin` (service key) looks up login emails.
 */
export async function emailWeekPlan(
  db: SupabaseClient,
  admin: SupabaseClient,
  opts: { weekStart: string; today: string; plantId: string | null; note: string; senderName: string; baseUrl: string },
): Promise<{ recipients: WeekRecipient[]; unassigned: number }> {
  const week = mondayOf(opts.weekStart);
  const data = await loadCropTasks(db, { today: opts.today, plantId: opts.plantId });
  const open = weekTasks(data.tasks, week).filter((t) => t.status !== "done");
  const byPerson = new Map<string, { name: string; tasks: typeof open }>();
  for (const t of open) {
    if (!t.assignment) continue;
    const g = byPerson.get(t.assignment.assigneeId) ?? { name: t.assignment.assigneeName, tasks: [] };
    g.tasks.push(t);
    byPerson.set(t.assignment.assigneeId, g);
  }
  const unassigned = open.filter((t) => !t.assignment).length;
  const recipients: WeekRecipient[] = [];
  const url = `${opts.baseUrl}/tasks/week?start=${week}`;
  for (const [id, p] of byPerson) {
    let email = "";
    try {
      const { data: u } = await admin.auth.admin.getUserById(id);
      email = u?.user?.email ?? "";
    } catch {
      email = "";
    }
    const groups = weekGroups(p.tasks);
    if (!email) {
      recipients.push({ user_id: id, name: p.name, email: "", tasks: groups.length, ok: false, error: "ไม่มีอีเมล" });
      continue;
    }
    if (recipients.length) await new Promise((r) => setTimeout(r, 600)); // Resend: ~2 emails per second
    const res = await sendEmail({
      to: [email],
      subject: weekEmailSubject(week, groups.length),
      html: weekEmailHtml({ name: p.name, senderName: opts.senderName, weekStart: week, groups, note: opts.note, url }),
      text: `แผนงานสัปดาห์ ${weekLabel(week)}\n${groups.map((g) => `- ${g.taskName}: ${g.plots.join(", ")}`).join("\n")}\nเปิดดู/ตอบกลับ: ${url}`,
    });
    recipients.push({ user_id: id, name: p.name, email, tasks: groups.length, ok: res.ok, ...(res.ok ? {} : { error: res.error.slice(0, 200) }) });
  }
  return { recipients, unassigned };
}
