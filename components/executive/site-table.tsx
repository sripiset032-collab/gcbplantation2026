/* eslint-disable @next/next/no-img-element -- small static thumbnails, also rendered in the PDF */
import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { AREA_STAGES } from "@/lib/constants";
import type { ExecData, SiteRow } from "@/lib/executive";
import { thaiDate } from "@/lib/executive";
import { formatBaht, formatNumber, formatTonNumber } from "@/lib/format";
import { Bar, C, NA, pct, Section } from "@/components/executive/ui";

/** ผลการดำเนินงานรายพื้นที่ */
export function SiteTable({ data, report = false }: { data: ExecData; report?: boolean }) {
  const th = `font-semibold ${report ? "px-1.5 py-1 text-[10px]" : "px-3 py-2 text-xs"}`;
  return (
    <Section title="ผลการดำเนินงานรายพื้นที่" hint={`(ส่งมอบ: ${data.period.mode === "day" ? "วันนี้" : data.period.label})`} icon={MapPin} report={report}>
      <div className="report-table overflow-x-auto">
        <table className="w-full min-w-[460px] border-separate border-spacing-0">
          <thead>
            <tr style={{ background: C.light, color: C.forest }}>
              <th className={`${th} rounded-l-lg text-left`}>พื้นที่</th>
              <th className={`${th} text-right`}>จำนวนไร่</th>
              <th className={`${th} text-right`}>แปลงย่อย</th>
              <th className={`${th} text-right`}>ส่งมอบ (ตัน)</th>
              <th className={`${th} rounded-r-lg text-left ${report ? "w-[22%]" : "w-[24%]"}`}>ความคืบหน้า</th>
            </tr>
          </thead>
          {data.sites.map((s) => (
            <SiteBody key={s.plantId} s={s} report={report} showProfit={data.showProfit} />
          ))}
        </table>
      </div>
      {!report && <p className="mt-2 text-[11px]" style={{ color: C.sub }}>กดชื่อพื้นที่เพื่อเปิดหน้ารายละเอียด · กดลูกศรเพื่อดูรายได้ ต้นทุน และการส่งมอบล่าสุด</p>}
    </Section>
  );
}

function SiteBody({ s, report, showProfit }: { s: SiteRow; report: boolean; showProfit: boolean }) {
  const td = report ? "px-1.5 py-1.5 text-[11px]" : "px-3 py-2.5 text-sm";
  const name = (
    <span className="flex items-center gap-2">
      <img src={s.photo} alt="" className={`shrink-0 rounded-lg object-cover ring-1 ring-black/5 ${report ? "h-6 w-9" : "h-9 w-14"}`} />
      <b className={report ? "text-[12px]" : "text-[15px]"} style={{ color: C.text }}>
        {s.name}
      </b>
    </span>
  );
  const row = (
    <>
      <td className={`${td} border-b`} style={{ borderColor: C.border }}>
        {report ? (
          name
        ) : (
          <Link href={`/dashboard/area/${encodeURIComponent(s.code)}`} className="hover:underline">
            {name}
          </Link>
        )}
      </td>
      <td className={`${td} border-b text-right tabular-nums`} style={{ borderColor: C.border, color: C.text }}>
        {formatNumber(s.areaRai)} ไร่
      </td>
      <td className={`${td} border-b text-right tabular-nums`} style={{ borderColor: C.border, color: C.text }}>
        {formatNumber(s.subPlots)} แปลง
      </td>
      <td className={`${td} border-b text-right font-semibold tabular-nums`} style={{ borderColor: C.border, color: C.text }}>
        {formatTonNumber(s.tons)}
      </td>
      <td className={`${td} border-b`} style={{ borderColor: C.border }}>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Bar value={s.progress} height={report ? 6 : 8} label={`${s.name} ${pct(s.progress)}`} />
          </div>
          <span className={`w-10 text-right font-bold tabular-nums ${report ? "text-[10.5px]" : "text-[13px]"}`} style={{ color: C.emerald }}>
            {pct(s.progress)}
          </span>
        </div>
      </td>
    </>
  );
  if (report) {
    return (
      <tbody>
        <tr>{row}</tr>
      </tbody>
    );
  }
  const facts: [string, string][] = [
    ["รายได้", formatBaht(s.revenue)],
    ["ต้นทุน", formatBaht(s.cost)],
    ["กำไร", s.profit === null ? "—" : formatBaht(s.profit)],
    ["ต้นทุน/ตัน", s.costPerTon === null ? (showProfit ? NA : "—") : `${formatBaht(s.costPerTon)}`],
    ["ผลผลิต/ไร่ที่ตัด", s.yieldPerRai === null ? NA : `${s.yieldPerRai.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ตัน`],
  ];
  return (
    <tbody className="group/site">
      <tr>{row}</tr>
      <tr>
        <td colSpan={5} className="p-0">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1 px-3 py-1 text-xs font-semibold hover:bg-[#F1F7F4]" style={{ color: C.emerald }}>
              <ChevronRight className="size-3.5 transition group-open:rotate-90" aria-hidden /> รายละเอียด {s.name}
            </summary>
            <div className="grid gap-3 bg-[#F6FAF8] px-4 py-3 text-xs md:grid-cols-3">
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt style={{ color: C.sub }}>{k}</dt>
                    <dd className="font-semibold tabular-nums" style={{ color: C.text }}>
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="space-y-1">
                <p className="font-semibold" style={{ color: C.text }}>
                  กิจกรรมรายขั้นตอน
                </p>
                {AREA_STAGES.map((name, i) => (
                  <div key={name} className="grid grid-cols-[70px_1fr_40px] items-center gap-2">
                    <span style={{ color: C.sub }}>{name}</span>
                    <Bar value={s.stages[i] ?? 0} height={6} />
                    <span className="text-right tabular-nums">{pct(s.stages[i] ?? 0)}</span>
                  </div>
                ))}
              </div>
              <div>
                <p className="mb-1 font-semibold" style={{ color: C.text }}>
                  ส่งมอบล่าสุดในช่วงนี้
                </p>
                {s.lastDeliveries.length === 0 ? (
                  <p style={{ color: C.sub }}>ไม่มีการส่งมอบ</p>
                ) : (
                  <ul className="space-y-0.5">
                    {s.lastDeliveries.map((d) => (
                      <li key={d.date} className="flex justify-between gap-2 tabular-nums">
                        <span style={{ color: C.sub }}>{thaiDate(d.date, true)}</span>
                        <span>
                          {formatTonNumber(d.tons)} ตัน · {formatBaht(d.revenue)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <Link href={`/deliveries?plant=${encodeURIComponent(s.code)}`} className="mt-1 inline-block font-semibold underline" style={{ color: C.emerald }}>
                  ดูประวัติการส่งมอบทั้งหมด
                </Link>
              </div>
            </div>
          </details>
        </td>
      </tr>
    </tbody>
  );
}
