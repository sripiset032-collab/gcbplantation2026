import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { homeOf, isPM } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { loadDailyOps } from "@/lib/daily-ops";
import { dailyOpsHtml, dailyOpsSubject } from "@/lib/daily-ops-email";
import { dailyPeople, loadDailyReportSettings } from "@/lib/daily-ops-send";
import { DailyReportView } from "@/components/reports/daily-report-view";

export const metadata: Metadata = { title: "อีเมลรายงานประจำวัน" };
export const maxDuration = 300;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Step 46: preview of the daily operations email + who gets it (PM edits, ผู้บริหาร views). */
export default async function DailyReportPage({ searchParams }: { searchParams: Promise<{ date?: string; money?: string }> }) {
  const [{ date: dateParam, money }, session] = await Promise.all([searchParams, requireSession()]);
  const role = session.profile.role;
  if (role !== "owner" && role !== "executive") redirect(homeOf(role));
  const today = todayInBangkok();
  // step 46c: the 07:00 email reports yesterday, so the preview starts there too
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const date = dateParam && DATE_RE.test(dateParam) && dateParam <= today ? dateParam : yesterday;
  const withMoney = money !== "0";
  const supabase = await createClient();
  const pm = isPM(role);
  const [d, { ready, settings }, logRes, people] = await Promise.all([
    loadDailyOps(supabase, date),
    loadDailyReportSettings(supabase),
    supabase.from("daily_report_sends").select("report_date, sent_at, sent, failed, note").order("report_date", { ascending: false }).limit(10),
    pm && serviceKeyStatus() === "ok" ? dailyPeople(createAdminClient()).catch(() => []) : Promise.resolve([]),
  ]);
  const mapUrls = Object.fromEntries(d.maps.map((m) => [m.plantId, `/api/daily-report/map?date=${date}&plant=${m.plantId}`]));
  const html = dailyOpsHtml(d, { withMoney, baseUrl: "", mapUrls });
  const log = ((logRes.error ? [] : logRes.data ?? []) as { report_date: string; sent_at: string | null; sent: number; failed: string[]; note: string }[]).map((r) => ({
    date: String(r.report_date).slice(0, 10),
    sentAt: r.sent_at,
    sent: r.sent,
    failed: Array.isArray(r.failed) ? r.failed.length : 0,
    note: r.note,
  }));
  return (
    <DailyReportView
      key={`${date}-${withMoney}`}
      date={date}
      today={today}
      withMoney={withMoney}
      subject={dailyOpsSubject(d)}
      html={html}
      empty={d.empty}
      ready={ready}
      settings={settings}
      people={people}
      log={log}
      canManage={pm}
      health={{
        cronSecret: !!process.env.CRON_SECRET?.trim(),
        serviceKey: serviceKeyStatus() === "ok",
        resend: !!process.env.RESEND_API_KEY?.trim(),
      }}
    />
  );
}
