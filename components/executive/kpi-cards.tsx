import { ArrowDownRight, ArrowUpRight, Calculator, Coins, Lock, Tag, Target, TrendingUp, Truck, type LucideIcon } from "lucide-react";
import type { ExecData } from "@/lib/executive";
import { formatBaht, formatTonNumber } from "@/lib/format";
import { C, NA, pct } from "@/components/executive/ui";

interface Card {
  key: string;
  label: string;
  en: string;
  icon: LucideIcon;
  tint: string;
  value: string;
  unit?: string;
  sub?: string;
  chip?: { text: string; tone: "good" | "warn" | "neutral" };
  change?: { value: number | null; goodWhenUp: boolean } | null;
  locked?: boolean;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const change = (now: number, before: number) => (before ? ((now - before) / Math.abs(before)) * 100 : null);

/** Six executive KPI cards (one row on desktop). */
export function KpiCards({ data, report = false }: { data: ExecData; report?: boolean }) {
  const { main, mtd, prev, prevLabel } = data.kpi;
  const t = data.target;
  const day = data.period.mode === "day";
  const revAch = ratio(t.revenueActual, t.revenueTarget);
  const tonAch = ratio(t.tonsActual, t.tonsTarget);
  const profit = main.revenue - main.cost;
  const margin = ratio(profit, main.revenue);
  const avgPrice = ratio(main.revenue, main.tons);
  const avgCost = ratio(main.cost, main.tons);
  const tgtTag = day ? "MTD " : "";

  const cards: Card[] = [
    {
      key: "rev",
      label: "รายได้รวม",
      en: "Total Revenue",
      icon: Coins,
      tint: C.emerald,
      value: formatBaht(main.revenue),
      sub: day ? `MTD ${formatBaht(mtd.revenue)}${t.revenueTarget ? ` / เป้า ${formatBaht(t.revenueTarget)}` : ""}` : t.revenueTarget ? `เป้า ${formatBaht(t.revenueTarget)}` : `${main.deliveries} ใบส่งมอบ`,
      chip: revAch !== null ? { text: `${tgtTag}${pct(revAch * 100)} ของเป้า`, tone: "good" } : undefined,
      change: prev ? { value: change(main.revenue, prev.revenue), goodWhenUp: true } : null,
    },
    {
      key: "cost",
      label: "ต้นทุนรวม",
      en: "Total Cost",
      icon: Calculator,
      tint: "#3B73B9",
      value: formatBaht(main.cost),
      sub: `แปลง ${formatBaht(main.plantationCost)} · ส่วนกลาง ${formatBaht(main.centralCost)}`,
      change: prev ? { value: change(main.cost, prev.cost), goodWhenUp: false } : null,
    },
    data.showProfit
      ? {
          key: "profit",
          label: "กำไรสุทธิ",
          en: "Net Profit",
          icon: TrendingUp,
          tint: profit >= 0 ? C.emerald : "#C0392B",
          value: formatBaht(profit),
          sub: `อัตรากำไร ${margin === null ? NA : pct(margin * 100)}`,
          chip: margin !== null ? { text: profit >= 0 ? "มีกำไร" : "ขาดทุน", tone: profit >= 0 ? "good" : "warn" } : undefined,
          change: prev ? { value: change(profit, prev.revenue - prev.cost), goodWhenUp: true } : null,
        }
      : { key: "profit", label: "กำไรสุทธิ", en: "Net Profit", icon: Lock, tint: C.sub, value: "—", sub: "ดูได้เฉพาะ PM และผู้บริหาร", locked: true },
    {
      key: "price",
      label: "ราคาขายเฉลี่ย",
      en: "Avg. Selling Price",
      icon: Tag,
      tint: C.gold,
      value: avgPrice === null ? NA : formatBaht(avgPrice),
      unit: "บาท/ตัน",
      sub: "รายได้ ÷ ตันที่ส่งมอบ",
    },
    data.showProfit
      ? {
          key: "unitcost",
          label: "ต้นทุนเฉลี่ย",
          en: "Avg. Cost",
          icon: Target,
          tint: "#3B73B9",
          value: avgCost === null ? NA : formatBaht(avgCost),
          unit: "บาท/ตัน",
          sub: avgPrice !== null && avgCost !== null ? `ส่วนต่าง ${formatBaht(avgPrice - avgCost)}/ตัน` : "ต้นทุน ÷ ตันที่ส่งมอบ",
        }
      : { key: "unitcost", label: "ต้นทุนเฉลี่ย", en: "Avg. Cost", icon: Lock, tint: C.sub, value: "—", sub: "ดูได้เฉพาะ PM และผู้บริหาร", locked: true },
    {
      key: "tons",
      label: "ส่งมอบแล้ว",
      en: "Total Delivery",
      icon: Truck,
      tint: C.emerald,
      value: formatTonNumber(main.tons),
      unit: "ตัน",
      sub: day ? `MTD ${formatTonNumber(mtd.tons)} ตัน${t.tonsTarget ? ` / เป้า ${formatTonNumber(t.tonsTarget)}` : ""}` : t.tonsTarget ? `เป้าหมาย ${formatTonNumber(t.tonsTarget)} ตัน` : "ยังไม่ได้ตั้งเป้า",
      chip: tonAch !== null ? { text: `${tgtTag}${pct(tonAch * 100)} ของเป้า`, tone: "good" } : undefined,
      change: prev ? { value: change(main.tons, prev.tons), goodWhenUp: true } : null,
    },
  ];

  return (
    <div className={`grid ${report ? "grid-cols-6 gap-2" : "grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"}`}>
      {cards.map((c) => (
        <KpiCard key={c.key} c={c} report={report} prevLabel={prevLabel} />
      ))}
    </div>
  );
}

function KpiCard({ c, report, prevLabel }: { c: Card; report: boolean; prevLabel: string | null }) {
  const Icon = c.icon;
  const ch = c.change?.value ?? null;
  const good = ch !== null && (ch >= 0) === c.change!.goodWhenUp;
  return (
    <article
      className={`kpi-card relative overflow-hidden rounded-[14px] border bg-white ${report ? "px-2.5 py-2" : "px-3.5 py-3 shadow-[0_1px_2px_rgba(6,78,59,0.06),0_10px_24px_-14px_rgba(6,78,59,0.25)]"}`}
      style={{ borderColor: C.border, background: `linear-gradient(160deg, #FFFFFF 55%, ${c.tint}10 100%)` }}
    >
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${c.tint}, ${c.tint}55)` }} aria-hidden />
      <div className="flex items-center gap-2">
        <span
          className={`grid shrink-0 place-items-center rounded-xl ${report ? "size-6" : "size-9"}`}
          style={{ background: `${c.tint}1A`, color: c.tint }}
        >
          <Icon className={report ? "size-3.5" : "size-5"} aria-hidden />
        </span>
        <div className="min-w-0 leading-tight">
          <p className={`truncate font-bold ${report ? "text-[11px]" : "text-sm"}`} style={{ color: C.text }}>
            {c.label}
          </p>
          <p className={`truncate ${report ? "text-[8.5px]" : "text-[11px]"}`} style={{ color: C.sub }}>
            {c.en}
          </p>
        </div>
      </div>
      <p
        className={`mt-1.5 font-extrabold tabular-nums tracking-tight ${report ? "text-[20px] leading-6" : "text-[26px] leading-8 sm:text-[28px]"}`}
        style={{ color: c.locked ? C.sub : c.tint === C.gold ? "#9A7A12" : c.tint }}
      >
        {c.value}
        {c.unit && <span className={`ml-1 font-semibold ${report ? "text-[10px]" : "text-xs"}`} style={{ color: C.sub }}>{c.unit}</span>}
      </p>
      {c.sub && (
        <p className={`truncate ${report ? "text-[9.5px]" : "text-xs"}`} style={{ color: C.sub }} title={c.sub}>
          {c.sub}
        </p>
      )}
      <div className={`flex flex-wrap items-center gap-1 ${report ? "mt-1" : "mt-2"} empty:hidden`}>
        {c.chip && (
          <span
            className={`rounded-full font-semibold ${report ? "px-1.5 py-px text-[9px]" : "px-2 py-0.5 text-[11px]"}`}
            style={
              c.chip.tone === "good"
                ? { background: C.light, color: C.forest }
                : c.chip.tone === "warn"
                  ? { background: "#FDECEA", color: "#A93226" }
                  : { background: "#EEF2F5", color: C.sub }
            }
          >
            {c.chip.text}
          </span>
        )}
        {ch !== null && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full font-semibold ${report ? "px-1.5 py-px text-[9px]" : "px-2 py-0.5 text-[11px]"}`}
            style={good ? { background: "#E7F6EE", color: "#0F6E4A" } : { background: "#FFF4E5", color: "#9A5B00" }}
            title={prevLabel ?? undefined}
          >
            {ch >= 0 ? <ArrowUpRight className="size-3" aria-hidden /> : <ArrowDownRight className="size-3" aria-hidden />}
            {pct(Math.abs(ch), 0)} {report ? "" : <span className="font-normal opacity-80">{prevLabel?.replace("เทียบ", "vs ")}</span>}
          </span>
        )}
      </div>
    </article>
  );
}
