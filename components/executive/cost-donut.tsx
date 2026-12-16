import Link from "next/link";
import { Layers } from "lucide-react";
import type { CategorySlice, ExecData } from "@/lib/executive";
import { formatBaht } from "@/lib/format";
import { C, categoryColors, OTHER_COLOR, pct, Section } from "@/components/executive/ui";

const MAX_SLICES = 6;

/** ต้นทุนแยกตามหมวด — SVG donut + legend (sorted high → low, click → expense list). */
export function CostDonut({ data, report = false, expensesHref }: { data: ExecData; report?: boolean; expensesHref?: string }) {
  const total = data.kpi.main.cost;
  let slices: CategorySlice[] = data.categories.filter((c) => c.amount !== 0);
  if (slices.length > MAX_SLICES) {
    const keep = slices.slice(0, MAX_SLICES - 1);
    const rest = slices.slice(MAX_SLICES - 1);
    const amount = rest.reduce((a, c) => a + c.amount, 0);
    slices = [
      ...keep,
      {
        category: "อื่นๆ",
        amount,
        share: total > 0 ? (amount / total) * 100 : 0,
        plantation: rest.reduce((a, c) => a + c.plantation, 0),
        central: rest.reduce((a, c) => a + c.central, 0),
      },
    ];
  }
  const colors = categoryColors(slices.map((s) => s.category));
  const size = report ? 104 : 176;
  const r = size / 2 - (report ? 10 : 16);
  const stroke = report ? 18 : 30;
  const circ = 2 * Math.PI * r;
  const gap = slices.length > 1 ? 2 : 0;
  let offset = 0;

  return (
    <Section title="ต้นทุนแยกตามหมวด" hint={`(${data.period.mode === "day" ? "วันนี้" : data.period.label})`} icon={Layers} report={report}>
      {total <= 0 ? (
        <p className="grid h-full place-items-center text-sm" style={{ color: C.sub }}>
          ไม่มีค่าใช้จ่ายในช่วงนี้
        </p>
      ) : (
        <div className={`flex items-center ${report ? "gap-3" : "flex-col gap-4 sm:flex-row sm:gap-6"}`}>
          <div className="chart-container relative shrink-0" style={{ width: size, height: size }}>
            <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`ต้นทุนรวม ${formatBaht(total)}`}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EEF2F0" strokeWidth={stroke} />
              {slices.map((s) => {
                const len = Math.max(0, (s.amount / total) * circ);
                const dash = Math.max(0, len - gap);
                const el = (
                  <circle
                    key={s.category}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={colors.get(s.category)}
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${circ - dash}`}
                    strokeDashoffset={-offset}
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  >
                    <title>{`${s.category} ${formatBaht(s.amount)} (${pct(s.share)})`}</title>
                  </circle>
                );
                offset += len;
                return el;
              })}
            </svg>
            <div className="absolute inset-0 grid place-content-center text-center">
              <p className={report ? "text-[9px]" : "text-xs"} style={{ color: C.sub }}>
                ต้นทุนรวม
              </p>
              <p className={`font-extrabold tabular-nums ${report ? "text-[12.5px]" : "text-xl"}`} style={{ color: C.text }}>
                {formatBaht(total)}
              </p>
            </div>
          </div>
          <ul className={`w-full min-w-0 flex-1 ${report ? "space-y-0.5" : "space-y-1"}`}>
            {slices.map((s) => {
              const inner = (
                <>
                  <span className={`shrink-0 rounded ${report ? "size-2.5" : "size-3"}`} style={{ background: colors.get(s.category) ?? OTHER_COLOR }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate" style={{ color: C.text }}>
                    {s.category}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums" style={{ color: C.text }}>
                    {formatBaht(s.amount)}
                  </span>
                  <span className={`shrink-0 text-right tabular-nums ${report ? "w-9" : "w-12"}`} style={{ color: C.sub }}>
                    {pct(s.share)}
                  </span>
                </>
              );
              const cls = `flex items-center gap-2 rounded-lg border-b border-dashed last:border-0 ${report ? "px-1 py-px text-[10px]" : "px-2 py-1.5 text-sm"}`;
              return (
                <li key={s.category}>
                  {report || !expensesHref || s.category === "อื่นๆ" ? (
                    <div className={cls} style={{ borderColor: C.border }}>
                      {inner}
                    </div>
                  ) : (
                    <Link
                      href={`${expensesHref}${expensesHref.includes("?") ? "&" : "?"}category=${encodeURIComponent(s.category)}`}
                      className={`${cls} transition hover:bg-emerald-50`}
                      style={{ borderColor: C.border }}
                      title="ดูรายการค่าใช้จ่ายหมวดนี้"
                    >
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Section>
  );
}
