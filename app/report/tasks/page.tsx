/* eslint-disable @next/next/no-img-element -- report photos come from Supabase Storage at print time */
import type { Metadata } from "next";
import { requireWorkPages } from "@/lib/auth";
import { addDays } from "@/lib/crop-tasks";
import { qtyText } from "@/lib/day-plan";
import { todayInBangkok } from "@/lib/format";
import { getPlants, resolvePlant } from "@/lib/plants";
import { createClient } from "@/lib/supabase/server";
import { canSeeAll } from "@/lib/roles";
import { loadDailyOps } from "@/lib/daily-ops";
import { dailyOpsBody, opsPrintHeader } from "@/lib/daily-ops-email";
import { ReportToolbar } from "@/components/tasks/report-toolbar";
import { ReportMap, type ReportMapPlot } from "@/components/tasks/report-map";
import { ReportManage, type ManageItem } from "@/components/tasks/report-manage";
import {
  loadDailyReport,
  PHOTO_STAGE_LABEL,
  RESULT_LABEL,
  reportStats,
  shortDate,
  thaiLongDate,
  type TaskReportRow,
} from "@/lib/task-reports";

export const metadata: Metadata = { title: "สรุปงานประจำวัน เทียบแผน" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const rai = (n: number | null) => (n === null ? "-" : n.toLocaleString("th-TH", { maximumFractionDigits: 2 }));
const GREEN = "#1f5a2e";

const RESULT_CLASS: Record<string, string> = {
  done: "text-emerald-700",
  partial: "text-amber-700",
  moved: "text-amber-700",
  skipped: "text-slate-500",
};

/**
 * Step 46b: this page now shows the SAME report as the daily email (lib/daily-ops-email.ts), so the printed PDF,
 * the email and its attached PDF always agree. Money figures follow the viewer's role.
 * The older table layout is still at ?view=table.
 */
export default async function DailyReportPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; plant?: string | string[]; view?: string }>;
}) {
  const sp = await searchParams;
  if (sp.view === "table") return <DailyTaskReportPage sp={sp} />;
  const session = await requireWorkPages();
  const today = todayInBangkok();
  const date = sp.date && DATE_RE.test(sp.date) && sp.date <= today ? sp.date : today;
  const d = await loadDailyOps(await createClient(), date);
  const mapUrls = Object.fromEntries(d.maps.map((m) => [m.plantId, `/api/daily-report/map?date=${date}&plant=${m.plantId}`]));
  const body = dailyOpsBody(d, { withMoney: canSeeAll(session.profile.role), baseUrl: "", mapUrls, print: true });
  const STATUS_TH = { done: "เสร็จ", partial: "บางส่วน", moved: "เลื่อน", skipped: "ไม่ทำ" } as const;
  const isManager = session.profile.role === "owner" || session.profile.role === "admin";
  const manage: ManageItem[] = d.activities.map((a) => ({
    key: a.key,
    task: a.task,
    plots: a.plots.join(", "),
    status: STATUS_TH[a.status],
    source: a.fromDelivery ? "delivery" : a.fromActivity ? "activity" : "report",
    reportIds: a.reportIds ?? [],
    activityGroupId: a.activityGroupIds?.[0] ?? null,
    canDelete: isManager || (a.reporterIds ?? []).includes(session.userId),
  }));
  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 10mm 12mm; }
        .ops-sheet table { page-break-inside: auto; }
        .ops-sheet tr, .ops-sheet img { break-inside: avoid; }
        @media print {
          html, body { background: #fff !important; }
          .rp-sheet { box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <ReportToolbar title={`สรุปงาน Operation ประจำวัน ${date}`} date={date} prev={addDays(date, -1)} next={addDays(date, 1)} today={today} />
      <p className="mx-auto mb-2 w-full max-w-[210mm] px-4 text-right text-xs text-slate-500 sm:px-0 print:hidden">
        เนื้อหาเดียวกับอีเมลรายงานประจำวัน ·{" "}
        <a href={`/report/tasks?date=${date}&view=table`} className="text-sky-700 underline">
          ดูแบบตารางเดิม
        </a>
      </p>
      <article className="rp-sheet ops-sheet mx-auto w-full max-w-[210mm] bg-white p-5 text-slate-800 shadow-sm sm:p-[12mm]">
        <div dangerouslySetInnerHTML={{ __html: opsPrintHeader() + body }} />
      </article>
      <ReportManage items={manage} date={date} />
    </div>
  );
}

async function DailyTaskReportPage({ sp }: { sp: { date?: string; plant?: string | string[] } }) {
  const { date: dateParam, plant } = sp;
  const [, plants] = await Promise.all([requireWorkPages(), getPlants()]);
  const today = todayInBangkok();
  const date = dateParam && DATE_RE.test(dateParam) && dateParam <= today ? dateParam : today;
  const selected = resolvePlant(plants, plant);
  const supabase = await createClient();
  const r = await loadDailyReport(supabase, { date, plantId: selected?.id ?? null });
  const st = reportStats(r);
  const sources = [...new Set(r.reports.map((x) => x.source).filter(Boolean))];
  const scope = selected ? selected.source || selected.name : sources.length ? sources.join(" และ ") : "ทุกพื้นที่";

  const plan = r.reports.filter((x) => x.kind === "plan");
  const extra = r.reports.filter((x) => x.kind === "extra");
  // step 41b: answers to the day plan count as plan vs actual too
  const dayRows = extra.filter((x) => x.dayExtraId);

  // Section 1: one line per task × reporter (plots joined), extras on their own lines
  const actualRows: { key: string; task: string; plots: string; who: string; time: string; workers: string; actual: string; note: string; extra: boolean; cost: number | null }[] = [];
  // Step 35: cost = bills linked to the report's activity (each group once) + fuel drawn for the plots that day
  const costOf = (list: TaskReportRow[]): number | null => {
    const groups = new Set(list.map((x) => x.activityGroupId).filter(Boolean) as string[]);
    let sum = 0;
    let any = false;
    for (const g of groups) if (r.costs.groups[g]) { sum += r.costs.groups[g].amount; any = true; }
    for (const k of new Set(list.filter((x) => x.subPlotId).map((x) => `${x.subPlotId}|${x.reportDate}`)))
      if (r.costs.draws[k]) { sum += r.costs.draws[k].baht; any = true; }
    return any ? sum : null;
  };
  const grouped = new Map<string, TaskReportRow[]>();
  for (const x of plan) {
    const k = `${x.templateCode}|${x.reporterId}`;
    grouped.set(k, [...(grouped.get(k) ?? []), x]);
  }
  for (const [k, list] of grouped) {
    const worked = list.filter((x) => x.result === "done" || x.result === "partial");
    const a = list[0];
    actualRows.push({
      key: k,
      task: a.taskName,
      plots: list.map((x) => x.plotName).join(", "),
      who: a.reporterName,
      time: a.timeRange,
      workers: a.workers === null ? "" : String(a.workers),
      actual: worked.length
        ? `${worked.map((x) => x.plotName).join(", ")} · ${rai(worked.reduce((s, x) => s + (x.actualRai ?? 0), 0))} ไร่${a.hours ? ` · ${rai(a.hours)} ชม.` : ""}`
        : "ยังไม่ได้ทำ",
      note: [...new Set(list.map((x) => x.note).filter(Boolean))].join(" · ") || a.source,
      extra: false,
      cost: costOf(list),
    });
  }
  for (const x of extra)
    actualRows.push({
      key: x.id,
      task: x.taskName,
      plots: x.plotName,
      who: x.reporterName,
      time: x.timeRange,
      workers: x.workers === null ? "" : String(x.workers),
      actual: x.dayExtraId
        ? `${x.result === "moved" || x.result === "skipped" ? RESULT_LABEL[x.result] : qtyText(x.actualQty, x.qtyUnit) || RESULT_LABEL[x.result]}${x.note ? ` · ${x.note}` : ""}`
        : x.note || "ทำแล้ว",
      note: x.dayExtraId ? "แผนรายวัน" : x.plotName ? x.source : "",
      extra: !x.dayExtraId,
      cost: costOf([x]),
    });

  const mapPlots: ReportMapPlot[] = plan
    .filter((x) => x.subPlotId && x.workAreas.length)
    .map((x) => ({ id: x.subPlotId!, name: x.plotName, boundary: r.boundaries[x.subPlotId!]?.boundary ?? null, circles: x.workAreas }));

  // One report's photos are shared by all its plots: show each photo once, captioned by task + stage.
  const seen = new Set<string>();
  const uniquePhotos: { url: string; caption: string }[] = [];
  for (const x of r.reports)
    for (const p of x.photos) {
      if (seen.has(p.url)) continue;
      seen.add(p.url);
      uniquePhotos.push({ url: p.url, caption: `${x.taskName}${p.stage === "other" ? "" : ` · ${PHOTO_STAGE_LABEL[p.stage]}`}` });
    }
  uniquePhotos.splice(15);

  const moved = plan.filter((x) => x.result === "moved");
  const kpis = [
    { big: `${st.onPlan}/${st.planCount} งาน`, small: st.planCount ? `ตามแผน (${Math.round((st.onPlan / st.planCount) * 100)}%)` : "ยังไม่มีรายงานงานในแผน", cls: "bg-emerald-50 border-emerald-200 text-emerald-800" },
    {
      big: st.waterPlan ? `${rai(st.waterActual)} / ${rai(st.waterPlan)} ไร่` : `${st.photos} รูป`,
      small: st.waterPlan ? `รดน้ำจริงเทียบแผน (${Math.round((st.waterActual / st.waterPlan) * 100)}%)` : "รูปภาพประกอบ",
      cls: "bg-sky-50 border-sky-200 text-sky-800",
    },
    {
      big: `${st.moved + st.partial} งานยกไป`,
      small: moved.length ? moved.slice(0, 2).map((x) => `${x.plotName} → ${shortDate(x.movedTo ?? "")}`).join(" · ") : st.partial ? "ทำบางส่วน" : "ไม่มีงานค้าง",
      cls: "bg-amber-50 border-amber-200 text-amber-800",
    },
    { big: `${st.extra} งานนอกแผน`, small: extra.slice(0, 2).map((x) => x.taskName).join(" · ") || "-", cls: "bg-violet-50 border-violet-200 text-violet-800" },
    {
      big: r.costs.total ? `฿${Math.round(r.costs.total).toLocaleString("th-TH")}` : "N/A",
      small: r.costs.total ? "ต้นทุน (บิลที่ผูก + น้ำมันเบิก)" : "ยังไม่มีบิลผูกกับงานวันนี้",
      cls: "bg-slate-50 border-slate-200 text-slate-800",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 10mm 12mm; }
        @media print {
          html, body { background: #fff !important; }
          .rp-sheet { box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important; }
          .rp-avoid { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <ReportToolbar title={`สรุปงานประจำวัน ${date}`} date={date} prev={addDays(date, -1)} next={addDays(date, 1)} today={today} />

      <article className="rp-sheet mx-auto w-full max-w-[210mm] bg-white p-5 text-[12px] leading-relaxed text-slate-800 shadow-sm sm:p-[12mm]">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: GREEN }}>
              สรุปงาน Operation ประจำวัน เทียบแผน
            </h1>
            <p className="text-slate-500">GCB Plantation · {scope} · จากรายงานผลในปฏิทินงาน</p>
          </div>
          <p className="text-right text-slate-600">
            ผลการดำเนินงาน: <b className="text-slate-900">{thaiLongDate(date)}</b>
            <br />
            แผนงาน: <b className="text-slate-900">{thaiLongDate(r.next)}</b>
          </p>
        </header>

        {!r.ready && (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 print:hidden">
            ยังไม่ได้รัน SQL ขั้นที่ 33 (step33-task-reports.sql) ใน Supabase
          </p>
        )}

        <section className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5 print:grid-cols-5">
          {kpis.map((k) => (
            <div key={k.big} className={`rounded-lg border px-3 py-2 ${k.cls}`}>
              <p className="text-lg font-bold">{k.big}</p>
              <p className="text-[11px] opacity-90">{k.small}</p>
            </div>
          ))}
        </section>

        <Bar>
          ส่วนที่ 1 — ผลการดำเนินงาน {shortDate(date)}/{Number(date.slice(0, 4)) + 543}
          {r.reporters ? ` (ผู้รายงาน ${r.reporters} คน${r.workers ? ` · กำลังพล ${r.workers} คน` : ""})` : ""}
        </Bar>
        {actualRows.length === 0 ? (
          <p className="py-3 text-slate-500">ยังไม่มีรายงานผลของวันนี้</p>
        ) : (
          <Table head={["#", "งาน", "ผู้รายงาน", "ช่วงเวลา", "คน", "Actual", "ต้นทุน", "หมายเหตุ"]}>
            {actualRows.map((x, i) => (
              <tr key={x.key} className="rp-avoid">
                <Td>{i + 1}</Td>
                <Td className={x.extra ? "font-semibold text-violet-700" : ""}>
                  {x.task}
                  {x.extra ? " (นอกแผน)" : ""}
                  {x.plots && <span className="block text-[11px] font-normal text-slate-500">{x.plots}</span>}
                </Td>
                <Td>{x.who}</Td>
                <Td>{x.time}</Td>
                <Td>{x.workers}</Td>
                <Td>{x.actual}</Td>
                <Td className="whitespace-nowrap tabular-nums">{x.cost === null ? <span className="text-slate-400">N/A</span> : `฿${Math.round(x.cost).toLocaleString("th-TH")}`}</Td>
                <Td>{x.note}</Td>
              </tr>
            ))}
          </Table>
        )}

        {(plan.length > 0 || dayRows.length > 0 || r.unreported.length > 0) && (
          <>
            <h2 className="mt-4 mb-1.5 border-l-4 border-emerald-600 pl-2 font-bold text-emerald-800">1.1 เทียบแผน {shortDate(date)}</h2>
            <div className={mapPlots.length ? "grid gap-3 sm:grid-cols-[1.15fr_1fr] print:grid-cols-[1.15fr_1fr]" : ""}>
              <Table head={["แผน", "Actual", "ผล", "ต่อไป"]}>
                {plan.map((x) => (
                  <tr key={x.id} className="rp-avoid">
                    <Td>
                      {x.taskName} {x.plotName} {x.planRai !== null && <span className="text-slate-500">{rai(x.planRai)} ไร่</span>}
                      {x.assigneeName && <span className="block text-[11px] text-slate-500">ผู้รับผิดชอบ {x.assigneeName}</span>}
                    </Td>
                    <Td>
                      {x.result === "moved" || x.result === "skipped" ? "ยังไม่ได้ทำ" : `${rai(x.actualRai)} ไร่`}
                      {x.workAreas.length > 0 && <span className="block text-[11px] text-sky-700">วาดบนแผนที่ {x.workAreas.length} วง</span>}
                    </Td>
                    <Td className={`font-semibold ${RESULT_CLASS[x.result]}`}>
                      {RESULT_LABEL[x.result]}
                      {x.result === "partial" && x.planRai ? ` ${Math.round(((x.actualRai ?? 0) / x.planRai) * 100)}%` : ""}
                      {x.movedTo ? ` ${shortDate(x.movedTo)}` : ""}
                    </Td>
                    <Td>{x.result === "done" ? "ปิดงาน" : x.movedTo ? `${shortDate(x.movedTo)} ${x.result === "partial" ? "เก็บตก" : "ทำต่อ"}` : x.note || "-"}</Td>
                  </tr>
                ))}
                {dayRows.map((x) => (
                  <tr key={x.id} className="rp-avoid">
                    <Td>
                      {x.taskName} {x.plotName} {x.planQty !== null && <span className="text-slate-500">{qtyText(x.planQty, x.qtyUnit)}</span>}
                      <span className="block text-[11px] text-slate-500">แผนรายวัน · รายงานโดย {x.reporterName || "-"}</span>
                    </Td>
                    <Td>{x.result === "moved" || x.result === "skipped" ? "ยังไม่ได้ทำ" : qtyText(x.actualQty, x.qtyUnit) || "ทำแล้ว"}</Td>
                    <Td className={`font-semibold ${RESULT_CLASS[x.result]}`}>
                      {RESULT_LABEL[x.result]}
                      {x.result === "partial" && x.planQty ? ` ${Math.round(((x.actualQty ?? 0) / x.planQty) * 100)}%` : ""}
                    </Td>
                    <Td>{x.result === "done" ? "ปิดงาน" : x.movedTo ? `${shortDate(x.movedTo)} ${x.result === "partial" ? "เก็บตก" : "ทำต่อ"}` : x.note || "-"}</Td>
                  </tr>
                ))}
                {r.unreported.map((u) => (
                  <tr key={`${u.taskName}${u.assignee}`} className="rp-avoid">
                    <Td>
                      {u.taskName} {u.plots.join(", ")}
                      {u.assignee && <span className="block text-[11px] text-slate-500">ผู้รับผิดชอบ {u.assignee}</span>}
                    </Td>
                    <Td className="text-slate-400">ไม่ได้รายงาน</Td>
                    <Td className="font-semibold text-rose-700">ไม่มีรายงาน</Td>
                    <Td>ติดตาม</Td>
                  </tr>
                ))}
              </Table>
              {mapPlots.length > 0 && (
                <figure className="rp-avoid">
                  <ReportMap plots={mapPlots} />
                  <figcaption className="mt-1 text-[10.5px] text-slate-500">พื้นที่ที่ทำจริง (สีฟ้า) ในขอบแปลง (สีเหลือง) จากที่วาดบนแผนที่</figcaption>
                </figure>
              )}
            </div>
          </>
        )}

        {uniquePhotos.length > 0 && (
          <section className="rp-avoid mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 print:grid-cols-5">
            {uniquePhotos.map((p) => (
              <figure key={p.url}>
                <img src={p.url} alt={p.caption} className="aspect-[4/3] w-full rounded object-cover" />
                <figcaption className="mt-0.5 text-center text-[10px] text-slate-500">{p.caption}</figcaption>
              </figure>
            ))}
          </section>
        )}

        <Bar>
          ส่วนที่ 2 — แผนงาน {shortDate(r.next)}/{Number(r.next.slice(0, 4)) + 543} (แผนรายวัน + ปฏิทินงาน + งานที่ยกมา)
        </Bar>
        {r.nextPlan.length === 0 ? (
          <p className="py-3 text-slate-500">ไม่มีงานในปฏิทินสำหรับวันนี้</p>
        ) : (
          <Table head={["#", "กิจกรรม", "แปลง", "ผู้รับผิดชอบ", "รายละเอียด / เงื่อนไข"]}>
            {r.nextPlan.map((x, i) => (
              <tr key={`${x.taskName}${i}`} className="rp-avoid">
                <Td>{i + 1}</Td>
                <Td>{x.taskName}</Td>
                <Td>
                  {x.plots.join(", ")}
                  {x.areaRai ? ` · ${rai(x.areaRai)} ไร่` : ""}
                </Td>
                <Td className={x.assignee ? "" : "text-slate-400 italic"}>{x.assignee ?? "ยังไม่มอบหมาย"}</Td>
                <Td>{x.detail}</Td>
              </tr>
            ))}
          </Table>
        )}

        <footer className="mt-4 flex justify-between border-t border-slate-200 pt-1.5 text-[10px] text-slate-400">
          <span>GCB Plantation · สร้างจากรายงานผลในปฏิทินงานแปลง</span>
          <span>{thaiLongDate(date)}</span>
        </footer>
      </article>
    </div>
  );
}

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="rp-avoid mt-4 mb-1.5 rounded-md px-3 py-1.5 text-[13px] font-bold text-white" style={{ background: GREEN }}>
      {children}
    </h2>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="bg-slate-100 px-1.5 py-1 text-left text-[11px] font-semibold text-slate-600">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <td className={`border-t border-slate-200 px-1.5 py-1 align-top ${className}`}>{children}</td>;
}
