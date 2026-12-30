import { COST_KINDS, sumByKind } from "@/lib/cost-kind";
import Link from "next/link";
import clsx from "clsx";
import {
  ArrowLeft,
  CalendarCheck,
  ChevronRight,
  ClipboardList,
  Coins,
  ExternalLink,
  Image as ImageIcon,
  Map as MapIcon,
  Pencil,
  Ruler,
  Scissors,
  Sprout,
  Truck,
  Wallet,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { VarianceBadge } from "@/components/ui/variance-badge";
import { ActivityStatusBadge } from "@/components/activities/status-badge";
import { GrowthBreakdown, MiniBar } from "@/components/map/growth-ui";
import { PlotLink } from "@/components/plots/plot-link";
import { PlotMiniMapLoader } from "@/components/plots/plot-mini-map-loader";
import { logSummary, type ScheduledTask, type TaskStatus } from "@/lib/crop-tasks";
import { formatBaht, formatNumber, formatPercent, formatThaiShortDate, percentOf } from "@/lib/format";
import { PLOT_STATUS, formatRai, formatRaiNganWa, plotStatus } from "@/lib/geo";
import { HEIGHT_LABEL, NDVI_LABEL } from "@/lib/growth";
import { plotGroupHref } from "@/lib/plot-links";
import type { PlotActivity, PlotDetail, PlotInfo } from "@/lib/plot-detail";

const tonFmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
const fmtTons = (v: number) => tonFmt.format(v);
const fmtDate = (d: string | null) => (d ? formatThaiShortDate(d) : "–");
const HARVEST_STAGE = 3;
/** Rows shown before the "ดูทั้งหมด" fold */
const FOLD = 12;

export interface PlotDetailViewProps {
  detail: PlotDetail;
  today: string;
  showProfit: boolean;
  /** sub-plot page: the plot · group page: the main plot name, e.g. "A1" */
  kind: "plot" | "group";
  title: string;
  /** sub-plots of the same main plot (for the chips at the top) */
  siblings: { id: string; name: string }[];
  group: string | null;
}

export function PlotDetailView({ detail, today, showProfit, kind, title, siblings, group }: PlotDetailViewProps) {
  const { plant, plots, activities, expenses, deliveries, tasks } = detail;
  const isGroup = kind === "group";
  const single = !isGroup ? plots[0] : null;
  const plantLabel = plant.source || plant.name;
  const mapHref = `/map?plant=${encodeURIComponent(plant.code)}${single ? `&focus=${single.id}` : ""}`;

  const area = plots.reduce((s, p) => s + p.areaRai, 0);
  const drawnArea = plots.reduce((s, p) => s + (p.boundary && p.boundaryAreaRai ? p.boundaryAreaRai : 0), 0);
  const drawnCount = plots.filter((p) => p.boundary).length;
  const cuts = activities.filter((a) => a.stageIndex === HARVEST_STAGE);
  const cutTons = cuts.reduce((s, a) => s + (a.tons ?? 0), 0);
  const soldTons = deliveries.reduce((s, d) => s + d.tons, 0);
  const revenue = deliveries.reduce((s, d) => s + d.amount, 0);
  const cost = expenses.reduce((s, e) => s + e.amount, 0);
  const kinds = sumByKind(expenses, (e) => e.stageName, (e) => e.amount);
  const budget = plots.reduce((s, p) => s + p.budget, 0);
  const targetTons = plots.reduce((s, p) => s + p.targetTons, 0);
  const weight = (p: PlotInfo) => (p.areaRai > 0 ? p.areaRai : 1);
  const wTotal = plots.reduce((s, p) => s + weight(p), 0) || 1;
  const actualPct = plots.reduce((s, p) => s + p.actualPercent * weight(p), 0) / wTotal;
  const planPct = plots.reduce((s, p) => s + p.planPercent * weight(p), 0) / wTotal;
  const variance = Math.round((actualPct - planPct) * 10) / 10;
  const lastCut =
    [...cuts.map((a) => a.actualDate), ...plots.map((p) => p.lastCutDate)].filter(Boolean).sort().at(-1) ?? null;
  const status = single ? plotStatus(single.plantingDate, single.lastCutDate, today) : null;

  const sections = [
    ["cuts", "การตัด", cuts.length],
    ["deliveries", "ขาย/ส่งมอบ", deliveries.length],
    ["activities", "กิจกรรม", activities.length],
    ["expenses", "ค่าใช้จ่าย", expenses.length],
    ["tasks", "ปฏิทินงาน", tasks.length],
    ["growth", "การเติบโต", detail.ndvi.length + detail.heights.length],
  ] as const;

  return (
    <div className="space-y-5">
      {/* --- Header --- */}
      <div className="space-y-3">
        <nav className="flex flex-wrap items-center gap-1 text-sm text-slate-500" aria-label="ตำแหน่ง">
          <Link href={`/map?plant=${encodeURIComponent(plant.code)}`} className="inline-flex items-center gap-1 hover:text-emerald-700">
            <ArrowLeft className="size-4" aria-hidden />
            {plantLabel}
          </Link>
          {group && (
            <>
              <ChevronRight className="size-4 text-slate-300" aria-hidden />
              {isGroup ? (
                <span className="font-medium text-slate-700">แปลง {group}</span>
              ) : (
                <Link href={plotGroupHref(plant.id, group)} className="hover:text-emerald-700">
                  แปลง {group}
                </Link>
              )}
            </>
          )}
          {single && (
            <>
              <ChevronRight className="size-4 text-slate-300" aria-hidden />
              <span className="font-medium text-slate-700">{single.name}</span>
            </>
          )}
        </nav>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-slate-900">
              {isGroup ? `แปลง ${title}` : title}
              {status && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: PLOT_STATUS[status.status].color }}
                >
                  {PLOT_STATUS[status.status].label}
                </span>
              )}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {isGroup
                ? `รวม ${plots.length} แปลงย่อย · ${plantLabel}`
                : [single?.cropType, plantLabel].filter(Boolean).join(" · ")}
              {single?.plantingDate && <> · ปลูก {fmtDate(single.plantingDate)}</>}
              {lastCut && <> · ตัดล่าสุด {fmtDate(lastCut)}</>}
              {status?.ageDays != null && status.ageDays >= 0 && (
                <> · อายุ {status.ageDays} วัน{status.since === "cut" ? "หลังตัด" : "หลังปลูก"}</>
              )}
            </p>
          </div>
          <Link
            href={mapHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-emerald-400 hover:text-emerald-800"
          >
            <MapIcon className="size-4" aria-hidden />
            เปิดในแผนที่ใหญ่
          </Link>
        </div>

        {siblings.length > 1 && group && (
          <div className="flex flex-wrap gap-1.5" aria-label={`แปลงย่อยของ ${group}`}>
            <Link
              href={plotGroupHref(plant.id, group)}
              className={clsx(
                "rounded-full border px-3 py-1 text-xs font-medium",
                isGroup
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-800",
              )}
            >
              รวม {group}
            </Link>
            {siblings.map((s) => (
              <Link
                key={s.id}
                href={`/plots/${s.id}`}
                className={clsx(
                  "rounded-full border px-3 py-1 text-xs font-medium",
                  single?.id === s.id
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-800",
                )}
              >
                {s.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* --- KPIs --- */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi icon={Ruler} label="พื้นที่ในระบบ" value={`${formatRai(area)} ไร่`} sub={formatRaiNganWa(area) + " (ไร่-งาน-วา)"} />
        <Kpi
          icon={MapIcon}
          label="พื้นที่ตามแผนที่"
          value={drawnCount ? `${formatRai(drawnArea)} ไร่` : "ยังไม่วาด"}
          sub={isGroup ? `วาดแล้ว ${drawnCount}/${plots.length} แปลง` : drawnCount ? formatRaiNganWa(drawnArea) : "วาดได้ที่หน้าแผนที่"}
        />
        <Kpi icon={Scissors} label="ตัดแล้ว" value={`${cuts.length} ครั้ง`} sub={cutTons ? `${fmtTons(cutTons)} ตัน` : lastCut ? `ล่าสุด ${fmtDate(lastCut)}` : "–"} />
        <Kpi
          icon={Truck}
          label="ขาย/ส่งมอบ"
          value={`${fmtTons(soldTons)} ตัน`}
          sub={targetTons ? `เป้า ${fmtTons(targetTons)} ตัน (${formatPercent(percentOf(soldTons, targetTons))})` : `${deliveries.length} เที่ยว`}
        />
        <Kpi icon={Coins} label="รายได้" value={formatBaht(revenue)} sub={soldTons ? `${formatBaht(revenue / soldTons)}/ตัน` : "–"} tone="emerald" />
        <Kpi
          icon={Wallet}
          label={showProfit ? "ต้นทุน · กำไร" : "ต้นทุน"}
          value={formatBaht(cost)}
          sub={
            showProfit
              ? `กำไร ${formatBaht(revenue - cost)}`
              : budget
                ? `${formatPercent(percentOf(cost, budget))} ของงบ`
                : area
                  ? `${formatBaht(cost / area)}/ไร่`
                  : "–"
          }
          tone={showProfit && revenue - cost < 0 ? "rose" : undefined}
        />
      </div>

      {/* --- Step 69: ต้นทุนแยกประเภท --- */}
      <dl className="grid gap-3 sm:grid-cols-3">
        {COST_KINDS.map((k) => (
          <div key={k.key} className="rounded-xl border border-l-4 border-slate-200 bg-white px-4 py-3" style={{ borderLeftColor: k.color }}>
            <dt className="text-xs text-slate-500">{k.label}</dt>
            <dd className="text-lg font-semibold text-slate-900 tabular-nums">{formatBaht(kinds[k.key])}</dd>
            <dd className="text-xs text-slate-500">{area > 0 ? `${formatBaht(kinds[k.key] / area)}/ไร่` : "–"}</dd>
          </div>
        ))}
      </dl>

      {/* --- Map + plot info --- */}
      <div className="grid gap-5 lg:grid-cols-5">
        <section className="relative isolate h-[340px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm lg:col-span-3 lg:h-auto lg:min-h-[360px]">
          {detail.neighbours.length ? (
            <PlotMiniMapLoader plots={detail.neighbours} focusIds={plots.map((p) => p.id)} today={today} workAreas={detail.workAreas} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-slate-500">
              <MapIcon className="size-8 text-slate-400" aria-hidden />
              ยังไม่ได้วาดขอบเขตแปลงบนแผนที่
              <Link href={mapHref} className="font-medium text-emerald-700 underline">
                ไปวาดที่หน้าแผนที่
              </Link>
            </div>
          )}
          {detail.neighbours.length > 0 && drawnCount === 0 && (
            <p className="absolute inset-x-3 top-3 z-[500] rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-600 shadow">
              {isGroup ? "แปลงย่อยกลุ่มนี้" : "แปลงนี้"}ยังไม่ได้วาดขอบเขต ·{" "}
              <Link href={mapHref} className="font-medium text-emerald-700 underline">
                วาดที่หน้าแผนที่
              </Link>
            </p>
          )}
        </section>

        <Card title={isGroup ? "ข้อมูลแปลง" : "ข้อมูลแปลงย่อย"} className="lg:col-span-2">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <Info label="พื้นที่">
              {formatRai(area)} ไร่ ({formatRaiNganWa(area)})
              {drawnCount > 0 && (
                <span className="block text-xs text-slate-500">
                  ตามแผนที่ {formatRai(drawnArea)} ไร่
                  {area > 0 && drawnCount === plots.length && ` · ต่าง ${formatPercent(percentOf(drawnArea - area, area))}`}
                </span>
              )}
            </Info>
            {single && <Info label="พืช">{single.cropType || "–"}</Info>}
            {single && <Info label="วันปลูก">{fmtDate(single.plantingDate)}</Info>}
            {single && single.plantedRai !== null && (
              <Info label="ปลูกจริง">
                {formatRai(Math.min(single.plantedRai, single.areaRai))} / {formatRai(single.areaRai)} ไร่ (
                {single.areaRai ? Math.round((Math.min(single.plantedRai, single.areaRai) / single.areaRai) * 100) : 0}%)
                {single.plantedRai < single.areaRai - 0.01 && (
                  <span className="block text-xs font-medium text-amber-700">เหลือปลูกเพิ่ม {formatRai(single.areaRai - single.plantedRai)} ไร่</span>
                )}
              </Info>
            )}
            <Info label="ตัดล่าสุด">
              {fmtDate(lastCut)}
              {single && single.lastFullCut !== lastCut && (
                <span className="block text-xs text-slate-500">ตัดครบทั้งพื้นที่ล่าสุด {single.lastFullCut ? fmtDate(single.lastFullCut) : "ยังไม่มี"}</span>
              )}
              {single?.cutProgress && (
                <span className="block text-xs font-medium text-orange-700">
                  รอบนี้ตัดแล้ว {formatRai(single.cutProgress.rai)}/{formatRai(single.cutProgress.target)} ไร่ · เหลือ{" "}
                  {formatRai(Math.max(0, single.cutProgress.target - single.cutProgress.rai))} ไร่
                </span>
              )}
            </Info>
            <Info label="งบประมาณ">{budget ? formatBaht(budget) : "–"}</Info>
            <Info label="เป้าผลผลิต">{targetTons ? `${fmtTons(targetTons)} ตัน` : "–"}</Info>
            {single?.note && <Info label="หมายเหตุ">{single.note}</Info>}
            <Info label="ความคืบหน้า">
              <div className="space-y-1.5">
                <ProgressBar value={actualPct} label="ความคืบหน้าจริง" />
                <p className="text-xs text-slate-500">
                  จริง {formatPercent(actualPct)} · แผน {formatPercent(planPct)}
                </p>
                <VarianceBadge
                  percent={variance}
                  label={variance > 0 ? `เร็วกว่าแผน +${variance}%` : variance < 0 ? `ช้ากว่าแผน ${variance}%` : "ตรงตามแผน"}
                />
              </div>
            </Info>
          </dl>
        </Card>
      </div>

      {/* --- Group: sub-plot table --- */}
      {isGroup && (
        <Card title={`แปลงย่อยใน ${title}`} description="แตะชื่อแปลงเพื่อดูรายละเอียดของแต่ละแปลงย่อย">
          <div className="-m-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <Th left>แปลงย่อย</Th>
                  <Th>พื้นที่ (ไร่)</Th>
                  <Th left>สถานะ</Th>
                  <Th left>ตัดล่าสุด</Th>
                  <Th>ส่งมอบ (ตัน)</Th>
                  <Th>รายได้</Th>
                  <Th>ต้นทุน</Th>
                  {showProfit && <Th>กำไร</Th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plots.map((p) => {
                  const st = plotStatus(p.plantingDate, p.lastCutDate, today);
                  const rev = deliveries.reduce((s, d) => s + plotShare(d, p.id).amount, 0);
                  const tons = deliveries.reduce((s, d) => s + plotShare(d, p.id).tons, 0);
                  const c = expenses.filter((e) => e.subPlotId === p.id).reduce((s, e) => s + e.amount, 0);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        <PlotLink id={p.id} name={p.name} />
                        {!p.boundary && <span className="ml-1.5 text-xs font-normal text-slate-400">(ยังไม่วาด)</span>}
                      </td>
                      <Td>{formatRai(p.areaRai)}</Td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                          <span className="size-2.5 rounded-full" style={{ backgroundColor: PLOT_STATUS[st.status].color }} />
                          {PLOT_STATUS[st.status].label}
                          {st.ageDays != null && st.ageDays >= 0 && <span className="text-slate-400">({st.ageDays} วัน)</span>}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{fmtDate(p.lastCutDate)}</td>
                      <Td>{fmtTons(tons)}</Td>
                      <Td>{formatBaht(rev)}</Td>
                      <Td>{formatBaht(c)}</Td>
                      {showProfit && (
                        <Td className={rev - c < 0 ? "text-rose-600" : "text-emerald-700"}>{formatBaht(rev - c)}</Td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* --- Section shortcuts --- */}
      <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1" aria-label="หัวข้อ">
        {sections.map(([id, label, count]) => (
          <a
            key={id}
            href={`#${id}`}
            className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-emerald-300 hover:text-emerald-800"
          >
            {label} <span className="tabular-nums text-slate-400">({count})</span>
          </a>
        ))}
      </nav>

      {detail.truncated && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          แสดงข้อมูลล่าสุด 1,000 รายการต่อหัวข้อ ดูรายการเก่ากว่านี้ได้ที่แต่ละแท็บ
        </p>
      )}

      {/* --- Cuts --- */}
      <Section id="cuts" icon={Scissors} title="ประวัติการตัด / เก็บเกี่ยว" description={cuts.length ? `${cuts.length} ครั้ง · รวม ${fmtTons(cutTons)} ตัน` : undefined}>
        {cuts.length ? (
          <Folded
            rows={cuts}
            render={(a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {fmtDate(a.actualDate ?? a.planDate)} · {a.taskName}
                    {isGroup && (
                      <>
                        {" · "}
                        <PlotLink id={a.subPlotId} name={a.subPlotName} />
                      </>
                    )}
                  </p>
                  {a.together.length > 0 && (
                    <p className="text-xs text-slate-500">
                      ตัดพร้อมกับ{" "}
                      {a.together.map((t, i) => (
                        <span key={t.id}>
                          {i > 0 && ", "}
                          <PlotLink id={t.id} name={t.name} />
                          {t.tons != null && ` (${t.est ? "≈ " : ""}${fmtTons(t.tons)} ตัน)`}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <p className="text-sm tabular-nums text-slate-700">
                  {a.tons != null && <b className="text-slate-900">{a.tonsEstimated && "≈ "}{fmtTons(a.tons)} ตัน</b>}
                  {a.actualRai != null && <> · {formatRai(a.actualRai)} ไร่</>}
                  {a.tons == null && a.actualRai == null && `${formatPercent(a.actualPercent)}`}
                </p>
              </li>
            )}
          />
        ) : (
          <Empty>
            ยังไม่มีบันทึกการตัด{lastCut ? ` (วันที่ตัดล่าสุดในปฏิทินงาน ${fmtDate(lastCut)})` : ""} · บันทึกการส่งมอบแล้วระบบจะลงการตัดให้อัตโนมัติ
          </Empty>
        )}
      </Section>

      {/* --- Deliveries --- */}
      <Section
        id="deliveries"
        icon={Truck}
        title="การขาย / ส่งมอบ"
        description={deliveries.length ? `${deliveries.length} เที่ยว · ${fmtTons(soldTons)} ตัน · ${formatBaht(revenue)}` : undefined}
      >
        {deliveries.length ? (
          <Folded
            rows={deliveries}
            render={(d) => (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {fmtDate(d.date)} · {d.customerName}
                    <span className="ml-1.5 text-xs font-normal text-slate-500">
                      {d.product} · {d.truckPlate} ·{" "}
                      <a href={`/dn/${d.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 underline hover:text-emerald-700">
                        {d.dnNumber}
                        <ExternalLink className="size-3" aria-hidden />
                      </a>
                    </span>
                  </p>
                  {(d.plots.length > 1 || isGroup) && (
                    <p className="text-xs text-slate-500">
                      {d.plots.length > 1 ? `แบ่ง ${d.plots.length} แปลง: ` : "แปลง "}
                      {d.plots.map((p, i) => (
                        <span key={p.id}>
                          {i > 0 && ", "}
                          <PlotLink id={p.id} name={p.name} />
                          {d.plots.length > 1 && ` ${p.est ? "≈ " : ""}${fmtTons(p.tons)} ตัน`}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <div className="text-right text-sm tabular-nums text-slate-700">
                  <p>
                    <b className="text-slate-900">{d.tonsEstimated && "≈ "}{fmtTons(d.tons)} ตัน</b>
                    {d.tonsEstimated && <span className="text-xs text-amber-700"> (ประมาณ)</span>}
                    {d.tons < d.netTons - 0.0005 && <span className="text-xs text-slate-500"> จาก {fmtTons(d.netTons)}</span>}
                    {" · "}
                    {formatBaht(d.amount)}
                  </p>
                  {d.rai != null && d.rai > 0 && (
                    <p className="text-xs text-emerald-700">
                      ตัด {formatRai(d.rai)} ไร่ · Yield {d.tonsEstimated && "≈ "}{(d.tons / d.rai).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน/ไร่
                    </p>
                  )}
                  <Link href={`/deliveries?focus=${d.id}`} className="text-xs text-emerald-700 underline decoration-dashed underline-offset-4">
                    ดูในหน้าส่งมอบ
                  </Link>
                </div>
              </li>
            )}
          />
        ) : (
          <Empty>ยังไม่มีการขายจาก{isGroup ? "แปลงกลุ่มนี้" : "แปลงนี้"}</Empty>
        )}
      </Section>

      {/* --- Activities --- */}
      <Section id="activities" icon={ClipboardList} title="กิจกรรมทั้งหมด" description={activities.length ? `${activities.length} รายการ` : undefined}>
        {activities.length ? (
          <Folded rows={activities} render={(a) => <ActivityRow key={a.id} a={a} showPlot={isGroup} />} />
        ) : (
          <Empty>ยังไม่มีกิจกรรม</Empty>
        )}
      </Section>

      {/* --- Expenses --- */}
      <Section id="expenses" icon={Wallet} title="ค่าใช้จ่ายของแปลง" description={expenses.length ? `${expenses.length} รายการ · ${formatBaht(cost)}` : undefined}>
        {expenses.length ? (
          <>
            <ul className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-3">
              {byCategory(expenses).map(([cat, amt]) => (
                <li key={cat} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                  {cat} <b className="tabular-nums">{formatBaht(amt)}</b>
                </li>
              ))}
            </ul>
            <Folded
              rows={expenses}
              render={(e) => (
                <li key={e.id} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-slate-900">
                      <span className="font-medium">{e.category}</span>
                      {e.description && <span className="text-slate-600"> · {e.description}</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {fmtDate(e.date)}
                      {e.splitNote && ` · ${e.splitNote}`}
                      {isGroup && (
                        <>
                          {" · "}
                          <PlotLink id={e.subPlotId} name={e.subPlotName} />
                        </>
                      )}
                      {e.auto && " · อัตโนมัติจากการขาย"}
                      {!e.verified && " · รอตรวจ"}
                      {e.receiptUrl && (
                        <>
                          {" · "}
                          <a href={e.receiptUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 underline hover:text-emerald-700">
                            <ImageIcon className="size-3" aria-hidden />
                            ใบเสร็จ
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-medium tabular-nums text-slate-900">{formatBaht(e.amount)}</p>
                    <Link href={`/expenses?focus=${e.id}`} className="text-xs text-emerald-700 underline decoration-dashed underline-offset-4">
                      ดูในหน้าค่าใช้จ่าย
                    </Link>
                  </div>
                </li>
              )}
            />
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
              ไม่รวมค่าใช้จ่ายส่วนกลาง Plant ที่ไม่ได้ผูกกับแปลง
            </p>
          </>
        ) : (
          <Empty>ยังไม่มีค่าใช้จ่ายที่ผูกกับ{isGroup ? "แปลงกลุ่มนี้" : "แปลงนี้"}</Empty>
        )}
      </Section>

      {/* --- Task calendar --- */}
      <Section id="tasks" icon={CalendarCheck} title="ปฏิทินงาน & รายงานผล (รอบปัจจุบัน)" description={taskSummary(tasks)}>
        {!detail.tasksReady ? (
          <Empty>ยังไม่ได้เปิดใช้ปฏิทินงาน (รัน SQL ขั้นที่ 17)</Empty>
        ) : tasks.length ? (
          <Folded
            rows={sortTasks(tasks)}
            render={(t) => (
              <li key={t.key} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-slate-900">
                    <span className="font-medium">{t.template.name}</span>
                    {isGroup && (
                      <>
                        {" · "}
                        <PlotLink id={t.subPlot.id} name={t.subPlot.name} />
                      </>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    กำหนด {fmtDate(t.dueDate)}
                    {t.log && ` · ทำเมื่อ ${fmtDate(t.log.doneDate)} · ${logSummary(t.template.kind, t.log)}`}
                    {t.log?.creatorName && ` · ${t.log.creatorName}`}
                    {t.assignment && <span className="text-sky-700"> · ผู้รับผิดชอบ {t.assignment.assigneeName}</span>}
                  </p>
                  {t.report && (
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                      <Link href={`/report/tasks?date=${t.report.date}`} className="text-sky-700 underline">
                        รายงานผล {fmtDate(t.report.date)} (PDF)
                      </Link>
                      {t.report.activityGroupId && (
                        <Link href={`/activities?tab=list&edit=${t.report.activityGroupId}`} className="text-sky-700 underline">
                          ดูในกิจกรรม
                        </Link>
                      )}
                    </p>
                  )}
                </div>
                <TaskChip status={t.status} days={t.daysToDue} />
              </li>
            )}
          />
        ) : (
          <Empty>
            {plots.some((p) => p.plantingDate) ? "ไม่มีงานในรอบนี้" : "ยังไม่ได้ตั้งวันปลูก จึงยังไม่มีปฏิทินงาน"} ·{" "}
            <Link href={`/tasks?plant=${encodeURIComponent(plant.code)}`} className="underline">
              ไปหน้าปฏิทินงาน
            </Link>
          </Empty>
        )}
      </Section>

      {/* --- Growth --- */}
      <Section id="growth" icon={Sprout} title="การเติบโต (NDVI ดาวเทียม · ความสูงต้น)">
        {!detail.growthReady ? (
          <Empty>ยังไม่ได้เปิดใช้แผนที่การเติบโต (รัน SQL ขั้นที่ 22)</Empty>
        ) : (
          <div className="grid gap-5 p-4 md:grid-cols-2">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">ดาวเทียม NDVI</h3>
              {detail.ndvi.length ? (
                <>
                  <p className="text-xs text-slate-500">
                    ภาพล่าสุด {fmtDate(detail.ndvi[0].date)}
                    {latestNdviMean(detail) != null && ` · NDVI เฉลี่ย ${latestNdviMean(detail)!.toFixed(2)}`}
                  </p>
                  <GrowthBreakdown breakdown={latestNdviBreakdown(detail)} labels={NDVI_LABEL} />
                  {ndviHistory(detail).length > 1 && (
                    <ul className="space-y-1 text-xs text-slate-600">
                      {ndviHistory(detail).map((h) => (
                        <li key={h.date} className="flex items-center gap-2">
                          <span className="w-20 shrink-0">{fmtDate(h.date)}</span>
                          <MiniBar breakdown={h.breakdown} className="h-2 flex-1" />
                          <span className="w-12 text-right tabular-nums">{h.mean != null ? h.mean.toFixed(2) : "–"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">ยังไม่มีภาพ NDVI · กด “ดึงภาพดาวเทียม” ที่หน้าแผนที่ ชั้น NDVI</p>
              )}
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">เดินวัดความสูงต้น</h3>
              {detail.heights.length ? (
                <ul className="space-y-2">
                  {detail.heights.slice(0, 10).map((h) => (
                    <li key={h.id} className="rounded-lg border border-slate-100 p-2.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium text-slate-900">
                          {fmtDate(h.date)}
                          {isGroup && (
                            <>
                              {" · "}
                              <PlotLink id={h.subPlotId} name={plots.find((p) => p.id === h.subPlotId)?.name ?? ""} />
                            </>
                          )}
                        </span>
                        <span className="tabular-nums text-slate-700">
                          {h.avgHeight != null ? `เฉลี่ย ${h.avgHeight.toFixed(2)} ม.` : "ยังไม่มีจุดวัด"}
                        </span>
                      </div>
                      {h.points > 0 && (
                        <>
                          <MiniBar breakdown={h.classes} className="mt-1.5 h-2" />
                          <p className="mt-1 text-xs text-slate-500">
                            {h.points} จุด · ต่ำสุด {h.minHeight!.toFixed(2)} · สูงสุด {h.maxHeight!.toFixed(2)} ม.
                            {h.note && ` · ${h.note}`}
                          </p>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">ยังไม่มีรอบวัด · เริ่มวัดได้ที่หน้าแผนที่ ชั้น “ความสูง”</p>
              )}
              <p className="text-[11px] text-slate-400">
                สีแท่ง: {HEIGHT_LABEL.good.split(" ")[0]} ≥1.75 · ปานกลาง 1.25–1.75 · ต่ำ 0.5–1.25 · ไม่มีต้น &lt;0.5 ม.
              </p>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function plotShare(d: PlotDetail["deliveries"][number], plotId: string) {
  const tons = d.plots.filter((p) => p.id === plotId).reduce((s, p) => s + p.tons, 0);
  return { tons, amount: d.netTons > 0 ? (d.totalAmount * tons) / d.netTons : 0 };
}

function byCategory(expenses: PlotDetail["expenses"]): [string, number][] {
  const m = new Map<string, number>();
  for (const e of expenses) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const TASK_ORDER: Record<TaskStatus, number> = { overdue: 0, due: 1, upcoming: 2, done: 3 };
function sortTasks(tasks: ScheduledTask[]) {
  return [...tasks].sort((a, b) => TASK_ORDER[a.status] - TASK_ORDER[b.status] || a.dueDate.localeCompare(b.dueDate));
}
function taskSummary(tasks: ScheduledTask[]): string | undefined {
  if (!tasks.length) return undefined;
  const c = (s: TaskStatus) => tasks.filter((t) => t.status === s).length;
  return `เสร็จ ${c("done")} · ถึงกำหนด ${c("due")} · เลยกำหนด ${c("overdue")} · รอถึงกำหนด ${c("upcoming")}`;
}

/** Latest scene per plot, summed (group pages add up their sub-plots). */
function latestPerPlot(detail: PlotDetail) {
  const seen = new Set<string>();
  return detail.ndvi.filter((n) => (seen.has(n.subPlotId) ? false : (seen.add(n.subPlotId), true)));
}
function latestNdviBreakdown(detail: PlotDetail) {
  const out = { good: 0, medium: 0, low: 0, bare: 0, other: 0 };
  for (const n of latestPerPlot(detail)) for (const k of Object.keys(out) as (keyof typeof out)[]) out[k] += n.breakdown[k];
  return out;
}
function latestNdviMean(detail: PlotDetail): number | null {
  const list = latestPerPlot(detail).filter((n) => n.meanNdvi != null);
  if (!list.length) return null;
  const w = (n: (typeof list)[number]) => Object.values(n.breakdown).reduce((a, b) => a + b, 0) || 1;
  return list.reduce((s, n) => s + n.meanNdvi! * w(n), 0) / list.reduce((s, n) => s + w(n), 0);
}
function ndviHistory(detail: PlotDetail) {
  const byDate = new Map<string, { date: string; breakdown: Record<string, number>; sum: number; w: number }>();
  for (const n of detail.ndvi) {
    const cur = byDate.get(n.date) ?? { date: n.date, breakdown: { good: 0, medium: 0, low: 0, bare: 0, other: 0 }, sum: 0, w: 0 };
    for (const [k, v] of Object.entries(n.breakdown)) cur.breakdown[k] += v;
    const w = Object.values(n.breakdown).reduce((a, b) => a + b, 0) || 1;
    if (n.meanNdvi != null) {
      cur.sum += n.meanNdvi * w;
      cur.w += w;
    }
    byDate.set(n.date, cur);
  }
  return [...byDate.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)
    .map((x) => ({
      date: x.date,
      breakdown: x.breakdown as { good: number; medium: number; low: number; bare: number; other: number },
      mean: x.w ? x.sum / x.w : null,
    }));
}

// ---------------------------------------------------------------------------

function Kpi({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  tone?: "emerald" | "rose";
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </p>
      <p
        className={clsx(
          "mt-1 truncate text-lg font-bold tabular-nums",
          tone === "emerald" ? "text-emerald-800" : tone === "rose" ? "text-rose-600" : "text-slate-900",
        )}
      >
        {value}
      </p>
      {sub && <p className="truncate text-xs tabular-nums text-slate-500">{sub}</p>}
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 text-slate-900">{children}</dd>
    </>
  );
}

function Section({
  id,
  icon: Icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-slate-100 px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon className="size-4 text-emerald-700" aria-hidden />
          {title}
        </h2>
        {description && <p className="text-xs tabular-nums text-slate-500">{description}</p>}
      </header>
      {children}
    </section>
  );
}

function Folded<T>({ rows, render }: { rows: T[]; render: (row: T) => React.ReactNode }) {
  const head = rows.slice(0, FOLD);
  const rest = rows.slice(FOLD);
  return (
    <>
      <ul className="divide-y divide-slate-100 text-sm">{head.map(render)}</ul>
      {rest.length > 0 && (
        <details className="group border-t border-slate-100">
          <summary className="cursor-pointer list-none px-4 py-2.5 text-center text-sm font-medium text-emerald-700 hover:bg-slate-50 group-open:hidden">
            ดูทั้งหมดอีก {formatNumber(rest.length)} รายการ
          </summary>
          <ul className="divide-y divide-slate-100 text-sm">{rest.map(render)}</ul>
        </details>
      )}
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}

function Th({ children, left }: { children: React.ReactNode; left?: boolean }) {
  return <th className={clsx("px-3 py-2 font-medium first:pl-4", left ? "text-left" : "text-right")}>{children}</th>;
}
function Td({ children, className }: { children: React.ReactNode; className?: string }) {
  return <td className={clsx("px-3 py-2.5 text-right tabular-nums text-slate-700", className)}>{children}</td>;
}

function TaskChip({ status, days }: { status: TaskStatus; days: number }) {
  const map: Record<TaskStatus, [string, string]> = {
    done: ["เสร็จแล้ว", "bg-emerald-50 text-emerald-800 ring-emerald-600/20"],
    due: ["ถึงกำหนด", "bg-amber-50 text-amber-800 ring-amber-600/20"],
    overdue: [`เลยกำหนด ${Math.abs(days)} วัน`, "bg-rose-50 text-rose-700 ring-rose-600/20"],
    upcoming: [days > 0 ? `อีก ${days} วัน` : "รอถึงกำหนด", "bg-slate-50 text-slate-600 ring-slate-500/20"],
  };
  const [label, cls] = map[status];
  return <span className={clsx("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset", cls)}>{label}</span>;
}

function ActivityRow({ a, showPlot }: { a: PlotActivity; showPlot: boolean }) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-2.5">
      <div className="min-w-0">
        <p className="text-slate-900">
          <span className="font-medium">{a.taskName}</span>
          <span className="text-slate-500"> · {a.stageName}</span>
          {showPlot && (
            <>
              {" · "}
              <PlotLink id={a.subPlotId} name={a.subPlotName} className="font-medium" />
            </>
          )}
        </p>
        <p className="text-xs text-slate-500">
          {a.actualDate ? `ทำจริง ${fmtDate(a.actualDate)}` : `แผน ${fmtDate(a.planDate)}`}
          {" · "}
          {formatPercent(a.actualPercent)}
          {a.tons != null && ` · ${a.tonsEstimated ? "≈ " : ""}${fmtTons(a.tons)} ตัน`}
          {a.actualRai != null && ` · ${formatRai(a.actualRai)} ไร่`}
          {a.creatorName && ` · ${a.creatorName}`}
          {a.photoUrl && (
            <>
              {" · "}
              <a href={a.photoUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 underline hover:text-emerald-700">
                <ImageIcon className="size-3" aria-hidden />
                รูป
              </a>
            </>
          )}
        </p>
        {a.together.length > 0 && (
          <p className="text-xs text-slate-500">
            ทำพร้อมกับ{" "}
            {a.together.map((t, i) => (
              <span key={t.id}>
                {i > 0 && ", "}
                <PlotLink id={t.id} name={t.name} />
              </span>
            ))}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <ActivityStatusBadge status={a.status} />
        <Link
          href={a.deliveryId ? `/deliveries?focus=${a.deliveryId}` : `/activities?edit=${encodeURIComponent(a.editKey)}`}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <Pencil className="size-3" aria-hidden /> {a.deliveryId ? "แก้ที่ใบส่งมอบ" : "แก้ไข"}
        </Link>
      </div>
    </li>
  );
}
