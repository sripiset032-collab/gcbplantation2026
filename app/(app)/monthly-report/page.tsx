import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { homeOf, isPM } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { loadMonthSummary, MONTH_RE, shiftMonth } from "@/lib/monthly-summary";
import { monthDeliveriesCsv, monthEmailHtml, monthExpensesCsv, monthPrintHtml, monthSubject } from "@/lib/monthly-summary-email";
import { DEFAULT_MONTHLY_SETTINGS, loadMonthlySettings, monthlyRecipients } from "@/lib/monthly-summary-send";
import { MonthlyReportView } from "@/components/reports/monthly-report-view";

export const metadata: Metadata = { title: "สรุปรายได้–ค่าใช้จ่ายรายเดือน" };
export const maxDuration = 60;

/** Step 56: monthly revenue / cost per Plant (PM, ผู้บริหาร, ฝ่ายบัญชี) + the email sent on the 1st. */
export default async function MonthlyReportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [{ month: monthParam }, session] = await Promise.all([searchParams, requireSession()]);
  const role = session.profile.role;
  if (role !== "owner" && role !== "executive" && role !== "accounting") redirect(homeOf(role));
  const thisMonth = todayInBangkok().slice(0, 7);
  // the email on the 1st closes LAST month, so the page starts there too
  const month = monthParam && MONTH_RE.test(monthParam) && monthParam <= thisMonth ? monthParam : shiftMonth(thisMonth, -1);
  const pm = isPM(role);
  // ฝ่ายบัญชี cannot read expenses through the app's normal rules, so the summary is read with the service key
  const hasKey = serviceKeyStatus() === "ok";
  const db = hasKey ? createAdminClient() : await createClient();
  const [s, { ready, settings }, logRes] = await Promise.all([
    loadMonthSummary(db, month),
    loadMonthlySettings(db),
    db.from("monthly_report_sends").select("report_month, sent_at, sent, failed, note").order("report_month", { ascending: false }).limit(12),
  ]);
  const recipients = pm && hasKey ? await monthlyRecipients(db, settings).catch(() => []) : [];
  const log = ((logRes.error ? [] : logRes.data ?? []) as { report_month: string; sent_at: string | null; sent: number; failed: string[]; note: string }[]).map((r) => ({
    month: String(r.report_month).slice(0, 7),
    sentAt: r.sent_at,
    sent: r.sent,
    failed: Array.isArray(r.failed) ? r.failed.length : 0,
    note: r.note,
  }));
  return (
    <MonthlyReportView
      key={month}
      month={month}
      thisMonth={thisMonth}
      subject={monthSubject(s)}
      html={monthEmailHtml(s, { baseUrl: "" })}
      printHtml={monthPrintHtml(s, { baseUrl: "" })}
      salesCsv={monthDeliveriesCsv(s)}
      expensesCsv={monthExpensesCsv(s)}
      empty={s.empty}
      ready={ready}
      settings={ready ? settings : DEFAULT_MONTHLY_SETTINGS}
      recipients={recipients.map((r) => `${r.name || r.email} <${r.email}>`)}
      log={log}
      canManage={pm}
    />
  );
}
