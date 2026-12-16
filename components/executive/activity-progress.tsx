import { ChevronDown, Grid2x2, LandPlot, Leaf, Sprout, Tractor, Truck, Wheat, type LucideIcon } from "lucide-react";
import type { ExecData, StageRow } from "@/lib/executive";
import { formatBaht, formatNumber } from "@/lib/format";
import { Bar, C, NA, pct, Section } from "@/components/executive/ui";

const ICONS: LucideIcon[] = [Tractor, Sprout, Leaf, Wheat, Truck];
const rai = (v: number) => `${v.toLocaleString("th-TH", { maximumFractionDigits: 1 })} ไร่`;

/** ความคืบหน้ารวมทุกกิจกรรม — cumulative rai done ÷ total rai, existing step-25 logic. */
export function ActivityProgress({ data, report = false }: { data: ExecData; report?: boolean }) {
  const size = report ? 80 : 128;
  const sw = report ? 8 : 12;
  const r = size / 2 - sw / 2 - 2;
  const circ = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, data.overallProgress));
  return (
    <Section title="ความคืบหน้ารวมทุกกิจกรรม" hint="(สะสมถึงปัจจุบัน)" icon={Sprout} report={report}>
      <div className={`flex ${report ? "gap-3" : "flex-col gap-4 sm:flex-row sm:gap-5"}`}>
        <div className={`flex shrink-0 items-center ${report ? "w-[108px] flex-col gap-1" : "gap-3 sm:w-44 sm:flex-col"}`}>
          <div className="chart-container relative" style={{ width: size, height: size }}>
            <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`ความคืบหน้ารวม ${pct(p)}`}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E5EEEA" strokeWidth={sw} />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={C.bright}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeDasharray={`${(p / 100) * circ} ${circ}`}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            </svg>
            <div className="absolute inset-0 grid place-content-center text-center">
              <p className={`font-extrabold tabular-nums ${report ? "text-[17px]" : "text-2xl"}`} style={{ color: C.text }}>
                {pct(p)}
              </p>
              <p className={report ? "text-[8px]" : "text-[10.5px]"} style={{ color: C.sub }}>
                ความคืบหน้ารวม
              </p>
            </div>
          </div>
          <div className={report ? "space-y-0 whitespace-nowrap text-[9.5px] leading-tight" : "space-y-1 text-sm"}>
            <p className="flex items-center gap-1.5" style={{ color: C.text }}>
              <LandPlot className={report ? "size-3.5" : "size-4"} style={{ color: C.emerald }} aria-hidden />
              <span style={{ color: C.sub }}>พื้นที่รวม</span> <b className="tabular-nums">{formatNumber(data.totalRai)} ไร่</b>
            </p>
            <p className="flex items-center gap-1.5" style={{ color: C.text }}>
              <Grid2x2 className={report ? "size-3.5" : "size-4"} style={{ color: C.emerald }} aria-hidden />
              <b className="tabular-nums">{formatNumber(data.plotCount)}</b> <span style={{ color: C.sub }}>แปลงย่อย</span>
            </p>
          </div>
        </div>
        <ul className={`min-w-0 flex-1 ${report ? "space-y-0.5 border-l pl-3" : "space-y-1.5 sm:border-l sm:pl-5"}`} style={{ borderColor: C.border }}>
          {data.stages.map((s) => (report ? <StaticRow key={s.index} s={s} /> : <ExpandRow key={s.index} s={s} />))}
        </ul>
      </div>
    </Section>
  );
}

function Head({ s, report }: { s: StageRow; report: boolean }) {
  const Icon = ICONS[s.index] ?? Leaf;
  return (
    <div className={`grid flex-1 items-center gap-2 ${report ? "grid-cols-[18px_66px_1fr_46px_34px]" : "grid-cols-[28px_84px_1fr_62px] sm:grid-cols-[28px_92px_1fr_74px_52px]"}`}>
      <span className={`grid place-items-center rounded-lg ${report ? "size-[18px]" : "size-7"}`} style={{ background: C.light, color: C.emerald }}>
        <Icon className={report ? "size-3" : "size-4"} aria-hidden />
      </span>
      <span className={`truncate font-semibold ${report ? "text-[10.5px]" : "text-sm"}`} style={{ color: C.text }}>
        {s.name}
      </span>
      <Bar value={s.donePercent} tick={s.planPercent} height={report ? 6 : 9} label={`${s.name} ${pct(s.donePercent)}`} />
      <span className={`text-right tabular-nums ${report ? "text-[9.5px]" : "hidden text-xs sm:block"}`} style={{ color: C.sub }}>
        {rai(s.doneRai)}
      </span>
      <span className={`text-right font-bold tabular-nums ${report ? "text-[10.5px]" : "text-sm"}`} style={{ color: C.text }}>
        {pct(s.donePercent)}
      </span>
    </div>
  );
}

function StaticRow({ s }: { s: StageRow }) {
  return (
    <li className="flex items-center py-0.5">
      <Head s={s} report />
    </li>
  );
}

function ExpandRow({ s }: { s: StageRow }) {
  const items: [string, string][] = [
    ["แผน (ไร่)", rai(s.planRai)],
    ["ทำจริง (ไร่)", rai(s.doneRai)],
    ["คงเหลือ", rai(s.remainingRai)],
    ["ต่างจากแผน", `${s.varianceRai >= 0 ? "+" : ""}${rai(s.varianceRai)}`],
    ["ต้นทุน/ไร่", s.costPerRai === null ? NA : `${formatBaht(s.costPerRai)}/ไร่`],
    ["แปลงเสร็จ", `${s.plotsDone} แปลง`],
    ["กำลังทำ", `${s.plotsStarted} แปลง`],
  ];
  return (
    <li>
      <details className="group rounded-lg open:bg-[#F6FAF8]">
        <summary className="flex cursor-pointer list-none items-center gap-1 rounded-lg px-1 py-1 hover:bg-[#F1F7F4]">
          <Head s={s} report={false} />
          <ChevronDown className="size-4 shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden />
        </summary>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 px-3 pb-2 pt-1 text-xs sm:grid-cols-4">
          {items.map(([k, v]) => (
            <div key={k}>
              <dt style={{ color: C.sub }}>{k}</dt>
              <dd className="font-semibold tabular-nums" style={{ color: k === "ต่างจากแผน" ? (s.varianceRai >= 0 ? C.emerald : "#9A5B00") : C.text }}>
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}
