import type { Metadata } from "next";
import { canSeeProfit, requireSeeAll } from "@/lib/auth";
import { bangkokStamp, loadExecutive, periodQuery, resolvePeriod, thaiDate } from "@/lib/executive";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { verifyReportToken } from "@/lib/report-token";
import type { Plant } from "@/lib/types";
import { ExecBoard, reportRows, ValidationChip } from "@/components/executive/exec-board";
import { parseHide } from "@/components/executive/sections";
import { ShareTools } from "@/components/executive/share-tools";
import { appBaseUrl } from "@/lib/email";
import { ExecHeader } from "@/components/executive/exec-header";
import { FitSheet, ReportToolbar } from "@/components/executive/report-toolbar";

type SP = { plant?: string | string[]; period?: string; date?: string; from?: string; to?: string; bare?: string; print?: string; hide?: string; rt?: string };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const sp = await searchParams;
  const date = one(sp.date) ?? todayInBangkok();
  return { title: { absolute: `GCB_Plantation_Daily_Report_${date}` } };
}

/**
 * Step 47 — Daily Executive Report: one A4 landscape page (297 × 210 mm),
 * same data + filters as /dashboard. ?bare=1 hides the toolbar (server PDF/PNG),
 * ?print=1 opens the print dialog.
 */
export default async function DailyExecutiveReport({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  // step 46c: signed link from the daily email cron (no signed-in user): read with the service key
  const token = sp.rt ? await verifyReportToken(sp.rt) : null;
  if (token && serviceKeyStatus() === "ok") return <CronExecReport sp={sp} showProfit={token.showProfit} />;
  const [session, plants] = await Promise.all([requireSeeAll(), getPlants()]);
  const today = todayInBangkok();
  const selectedPlant = resolvePlant(plants, sp.plant);
  const period = resolvePeriod({ period: sp.period, date: one(sp.date), from: one(sp.from), to: one(sp.to) }, today);
  const supabase = await createClient();
  const data = await loadExecutive(supabase, { plants, selectedPlant, showProfit: canSeeProfit(session.profile), period, today });
  const hide = parseHide(one(sp.hide));
  const query = periodQuery(period, selectedPlant?.code ?? null);
  const self = `/reports/daily-executive?${periodQuery(period, selectedPlant?.code ?? null, hide.size ? { hide: [...hide].join("-") } : {})}`;
  const fileBase = `GCB_Plantation_Daily_Report_${period.date}`;
  const bare = sp.bare === "1";

  return (
    <div className={`report-page min-h-screen ${bare ? "bg-white" : "bg-[#E9EFEC]"}`}>
      <style>{PRINT_CSS}</style>
      {!bare && (
        <ReportToolbar
          backHref={`/dashboard?${query}`}
          pdfHref={`/api/pdf?path=${encodeURIComponent(self)}&name=${fileBase}`}
          pngHref={`/api/pdf?format=png&path=${encodeURIComponent(self)}&name=${fileBase}`}
          fileBase={fileBase}
          autoPrint={sp.print === "1"}
        >
          <ValidationChip data={data} />
        </ReportToolbar>
      )}
      {!bare && (
        <ShareTools
          hidden={[...hide]}
          reportPath={self}
          reportUrl={`${await appBaseUrl()}${self}`}
          date={period.date}
          senderEmail={session.email}
        />
      )}
      <div className={bare ? "" : "px-2 py-5"}>
        <FitSheet>
          <article className="report-container report-sheet" id="report-sheet" style={{ gridTemplateRows: reportRows(hide) }}>
            <ExecHeader data={data} report subtitle="Daily Executive Report" />
            <ExecBoard data={data} report hide={hide} />
            <footer className="report-footer">
              <span>
                ช่วงรายงาน: {period.modeLabel} · {thaiDate(period.from, true)} – {thaiDate(period.to, true)}
              </span>
              <span>สร้างรายงานเมื่อ {bangkokStamp(data.generatedAt)}</span>
              <span>หน้า 1/1</span>
              <b>GCB Plantation | Internal Management Report</b>
            </footer>
          </article>
        </FitSheet>
      </div>
    </div>
  );
}

/** step 46c: bare report for the 07:00 email (service key, all plants unless ?plant=). */
async function CronExecReport({ sp, showProfit }: { sp: SP; showProfit: boolean }) {
  const admin = createAdminClient();
  const { data: plantRows } = await admin.from("plants").select("*").order("code");
  const plants = (plantRows ?? []) as Plant[];
  const today = todayInBangkok();
  const selectedPlant = resolvePlant(plants, sp.plant);
  const period = resolvePeriod({ period: sp.period, date: one(sp.date), from: one(sp.from), to: one(sp.to) }, today);
  const data = await loadExecutive(admin, { plants, selectedPlant, showProfit, period, today });
  const hide = parseHide(one(sp.hide));
  return (
    <div className="report-page min-h-screen bg-white">
      <style>{PRINT_CSS}</style>
      <FitSheet>
        <article className="report-container report-sheet" id="report-sheet" style={{ gridTemplateRows: reportRows(hide) }}>
          <ExecHeader data={data} report subtitle="Daily Executive Report" />
          <ExecBoard data={data} report hide={hide} />
          <footer className="report-footer">
            <span>
              ช่วงรายงาน: {period.modeLabel} · {thaiDate(period.from, true)} – {thaiDate(period.to, true)}
            </span>
            <span>สร้างรายงานเมื่อ {bangkokStamp(data.generatedAt)}</span>
            <span>หน้า 1/1</span>
            <b>GCB Plantation | Internal Management Report</b>
          </footer>
        </article>
      </FitSheet>
    </div>
  );
}

const PRINT_CSS = `
@page { size: A4 landscape; margin: 8mm; }
.report-sheet {
  width: 297mm; height: 210mm; box-sizing: border-box; padding: 8mm;
  background: #fff; color: #172B36; overflow: hidden;
  display: grid; gap: 2.2mm;
  box-shadow: 0 10px 40px -12px rgba(6,78,59,.35); border-radius: 4px;
  font-family: var(--font-sarabun), var(--font-inter), sans-serif;
}
.report-sheet > .grid { min-height: 0; }
.report-sheet > .grid > section { height: 100%; }
.report-footer {
  display: flex; gap: 14px; align-items: center; justify-content: space-between;
  font-size: 9px; color: #64748B; border-top: 1px solid #DCE5E1; padding-top: 1.5mm;
}
.report-footer b { color: #064E3B; }
@media print {
  html, body { margin: 0; padding: 0; background: white !important;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .no-print { display: none !important; }
  .report-page { background: white !important; min-height: 0 !important; }
  .report-page > div { padding: 0 !important; }
  .report-zoom { zoom: 1 !important; }
  .report-sheet { width: 281mm; height: 194mm; padding: 0; box-shadow: none; border-radius: 0; }
  .report-card, .kpi-card, .chart-container, .report-table { break-inside: avoid; page-break-inside: avoid; }
  .report-container { width: 100%; box-shadow: none; }
}
`;
