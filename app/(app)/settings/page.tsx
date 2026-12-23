import type { Metadata } from "next";
import { DocumentSettingsForm } from "@/components/settings/document-settings-form";
import { ExpenseCategoryManager } from "@/components/settings/expense-category-manager";
import { FuelMachineManager } from "@/components/settings/fuel-machine-manager";
import { DnSignerManager } from "@/components/settings/dn-signer-manager";
import { loadDnSigners } from "@/lib/dn-signers";
import { loadFuelMachines, loadFuelPurposes } from "@/lib/fuel";
import { FuelPurposeManager } from "@/components/settings/fuel-purpose-manager";
import { LineSettings } from "@/components/settings/line-settings";
import { loadLineLink, type LineLink } from "@/lib/delivery-line";
import { lineConfig } from "@/lib/line";
import { loadExpenseCategories } from "@/lib/expense-categories";
import { SettingsView } from "@/components/settings/settings-view";
import { loadDocumentSettings } from "@/lib/document-settings";
import { requireSeeAll } from "@/lib/auth";
import { appBaseUrl, emailConfig } from "@/lib/email";
import { serviceKeyStatus } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DailyReportEmailSettings } from "@/components/settings/daily-report-email-settings";
import { loadDailyReportSettings } from "@/lib/daily-ops-send";
import { addDays } from "@/lib/crop-tasks";
import { todayInBangkok } from "@/lib/format";
import { MonthlySummaryEmailSettings } from "@/components/settings/monthly-summary-email-settings";
import { loadMonthlySettings } from "@/lib/monthly-summary-send";
import { shiftMonth } from "@/lib/monthly-summary";

export const metadata: Metadata = { title: "ตั้งค่า & ทดสอบอีเมล" };

export default async function SettingsPage() {
  const { profile } = await requireSeeAll();

  const supabase = await createClient();
  const { data } = await supabase
    .from("app_settings")
    .select("admin_email, cc_email, updated_by, updated_at")
    .eq("id", 1)
    .maybeSingle<{ admin_email: string | null; cc_email: string | null; updated_by: string | null; updated_at: string }>();

  let updatedByName: string | null = null;
  if (data?.updated_by) {
    const { data: p } = await supabase.from("profiles").select("full_name").eq("id", data.updated_by).maybeSingle<{ full_name: string }>();
    updatedByName = p?.full_name || null;
  }

  const cfg = emailConfig();
  const appUrlEnv = process.env.NEXT_PUBLIC_APP_URL?.trim() || null;

  const [docSettings, categoryList, usageRes, machineList, signerList, purposeList, daily, monthly] = await Promise.all([
    loadDocumentSettings(supabase),
    loadExpenseCategories(supabase),
    supabase.from("v_expense_by_category").select("category, expense_count"),
    loadFuelMachines(supabase),
    loadDnSigners(supabase),
    loadFuelPurposes(supabase),
    loadDailyReportSettings(supabase),
    loadMonthlySettings(supabase),
  ]);
  const { data: lastRow } = await supabase
    .from("daily_report_sends")
    .select("report_date, sent_at, sent, failed, note")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ report_date: string; sent_at: string | null; sent: number; failed: unknown; note: string }>();
  const lastSend = lastRow
    ? { date: String(lastRow.report_date).slice(0, 10), sentAt: lastRow.sent_at, sent: lastRow.sent, failed: Array.isArray(lastRow.failed) ? (lastRow.failed as string[]) : [], note: lastRow.note ?? "" }
    : null;
  const lineCfg = lineConfig();
  const emptyLink: LineLink = { groupId: null, groupName: null, linkedAt: null, linkCode: null, linkCodeExpiresAt: null, ready: false, taskReminders: null, notifySales: null, notifyReports: null };
  const lineLink = serviceKeyStatus() === "ok" ? await loadLineLink().catch(() => emptyLink) : emptyLink;
  const baseForWebhook = appUrlEnv?.replace(/\/+$/, "") ?? (await appBaseUrl());
  const used = new Map<string, number>();
  for (const r of (usageRes.data ?? []) as { category: string; expense_count: number }[]) {
    used.set(r.category, (used.get(r.category) ?? 0) + Number(r.expense_count || 0));
  }

  return (
    <div className="space-y-6">
    <SettingsView
      canEdit={profile.role === "owner"}
      settings={{
        adminEmail: data?.admin_email ?? "",
        ccEmail: data?.cc_email ?? "",
        updatedAt: data?.updated_by ? data.updated_at : null,
        updatedByName,
      }}
      status={{
        resendKey: cfg.hasKey,
        from: cfg.from,
        fromIsDefault: !process.env.RESEND_FROM_EMAIL?.trim(),
        usesTestSender: cfg.usesTestSender,
        appUrl: appUrlEnv ?? (await appBaseUrl()),
        appUrlSet: Boolean(appUrlEnv && !appUrlEnv.includes("localhost")),
        serviceKey: serviceKeyStatus() === "ok",
      }}
    />
    {(profile.role === "owner" || profile.role === "executive") && (
      <DailyReportEmailSettings ready={daily.ready} initial={daily.settings} canEdit={profile.role === "owner"} yesterday={addDays(todayInBangkok(), -1)} today={todayInBangkok()} lastSend={lastSend} />
    )}
    {(profile.role === "owner" || profile.role === "executive") && (
      <MonthlySummaryEmailSettings ready={monthly.ready} initial={monthly.settings} canEdit={profile.role === "owner"} lastMonth={shiftMonth(todayInBangkok().slice(0, 7), -1)} />
    )}
    <div id="line" className="scroll-mt-64 lg:scroll-mt-24">
    <LineSettings
      canLink={profile.role === "owner"}
      canTest={profile.role === "owner"}
      hasToken={lineCfg.hasToken}
      hasSecret={lineCfg.hasSecret}
      ready={lineLink.ready}
      linked={Boolean(lineLink.groupId)}
      groupName={lineLink.groupName}
      linkedAt={lineLink.linkedAt}
      webhookUrl={`${baseForWebhook}/api/line/webhook`}
      webhookIsHttps={baseForWebhook.startsWith("https://")}
      taskReminders={lineLink.taskReminders}
      notifySales={lineLink.notifySales}
      notifyReports={lineLink.notifyReports}
      hasCronSecret={Boolean(process.env.CRON_SECRET?.trim())}
    />
    </div>
    <ExpenseCategoryManager
      categories={categoryList.categories.map((c) => ({ ...c, used: used.get(c.name) ?? 0 }))}
      managed={categoryList.managed}
      canEdit={profile.role === "owner"}
    />
    <FuelMachineManager
      machines={machineList.machines}
      managed={machineList.managed}
      canEdit={profile.role === "owner"}
    />
    <FuelPurposeManager purposes={purposeList} canEdit={profile.role === "owner"} />
    <DocumentSettingsForm initial={docSettings} canEdit={profile.role === "owner"} />
    <DnSignerManager signers={signerList.signers} managed={signerList.managed} canEdit={profile.role === "owner"} />
    </div>
  );
}
