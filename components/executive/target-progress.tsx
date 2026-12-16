import Link from "next/link";
import { Coins, Target, Truck } from "lucide-react";
import type { ExecData } from "@/lib/executive";
import { formatBaht, formatTonNumber } from "@/lib/format";
import { Bar, C, pct, Section } from "@/components/executive/ui";

/**
 * ความคืบหน้าเทียบเป้าหมาย — actual vs the full month target, plus a separate
 * reading against the plan pro-rated to the report date (never "behind" just
 * because the month is not over yet).
 */
export function TargetProgress({ data, report = false }: { data: ExecData; report?: boolean }) {
  const t = data.target;
  const rows = [
    {
      key: "rev",
      icon: Coins,
      name: "รายได้",
      actual: t.revenueActual,
      target: t.revenueTarget,
      plan: t.revenuePlanToDate,
      fmt: formatBaht,
      unit: "",
    },
    {
      key: "tons",
      icon: Truck,
      name: "ส่งมอบ",
      actual: t.tonsActual,
      target: t.tonsTarget,
      plan: t.tonsPlanToDate,
      fmt: (v: number) => formatTonNumber(v),
      unit: " ตัน",
    },
  ];
  return (
    <Section title="ความคืบหน้าเทียบเป้าหมาย" hint={`(${t.label})`} icon={Target} report={report}>
      {!t.hasTargets ? (
        <div className="grid h-full place-items-center rounded-xl border border-dashed p-4 text-center text-sm" style={{ borderColor: C.border, color: C.sub }}>
          <p>
            ยังไม่ได้ตั้งเป้ายอดขายของช่วงนี้
            {!report && (
              <>
                {" · "}
                <Link href="/targets" className="font-semibold underline" style={{ color: C.emerald }}>
                  ตั้งเป้าที่เมนูแผนเป้า
                </Link>
              </>
            )}
          </p>
        </div>
      ) : (
        <div className={report ? "space-y-1.5" : "space-y-4"}>
          {rows.map((r) => {
            const Icon = r.icon;
            const ach = r.target > 0 ? (r.actual / r.target) * 100 : null;
            const planPct = r.target > 0 ? (r.plan / r.target) * 100 : null;
            const vsPlan = r.plan > 0 ? (r.actual / r.plan) * 100 : null;
            const remaining = Math.max(0, r.target - r.actual);
            return (
              <div key={r.key} className={`grid items-center gap-x-3 ${report ? "grid-cols-[22px_1fr_78px] gap-y-0.5" : "grid-cols-[34px_1fr] gap-y-1 sm:grid-cols-[38px_1fr_118px]"}`}>
                <span className={`grid place-items-center rounded-xl ${report ? "size-[22px]" : "size-9"}`} style={{ background: C.light, color: C.emerald }}>
                  <Icon className={report ? "size-3.5" : "size-5"} aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={`truncate ${report ? "text-[11px]" : "text-sm"}`} style={{ color: C.text }}>
                      <b>{r.name}</b>{" "}
                      <span className="tabular-nums">
                        {r.fmt(r.actual)} / {r.fmt(r.target)}
                        {r.unit}
                      </span>
                    </p>
                    <p className={`shrink-0 font-extrabold tabular-nums ${report ? "text-[13px]" : "text-lg"}`} style={{ color: C.emerald }}>
                      {pct(ach)}
                    </p>
                  </div>
                  <div className="mt-1">
                    <Bar value={ach ?? 0} tick={planPct} height={report ? 7 : 11} label={`${r.name} ${pct(ach)} ของเป้า`} />
                  </div>
                  <p className={`mt-1 ${report ? "text-[9px]" : "text-[11.5px]"}`} style={{ color: C.sub }}>
                    แผนถึงวันที่รายงาน {r.fmt(r.plan)}
                    {r.unit} · ทำได้{" "}
                    <b style={{ color: vsPlan !== null && vsPlan >= 100 ? C.emerald : "#9A5B00" }}>{pct(vsPlan)} ของแผนถึงวันนี้</b>
                  </p>
                </div>
                <div
                  className={`rounded-xl text-center ${report ? "px-1.5 py-1" : "col-span-2 mt-1 px-3 py-2 sm:col-span-1 sm:mt-0"}`}
                  style={{ background: "#F1F5F3" }}
                >
                  <p className={report ? "text-[9px]" : "text-[11px]"} style={{ color: C.sub }}>
                    คงเหลือ
                  </p>
                  <p className={`font-bold tabular-nums ${report ? "text-[11.5px]" : "text-base"}`} style={{ color: C.text }}>
                    {r.fmt(remaining)}
                    {r.unit}
                  </p>
                </div>
              </div>
            );
          })}
          <p className={`flex items-center gap-1.5 ${report ? "text-[8px] leading-none" : "text-[11px]"}`} style={{ color: C.sub }}>
            <span className={`inline-block w-0.5 rounded bg-slate-700 ${report ? "h-2" : "h-3"}`} aria-hidden /> เส้นดำ = แผนถึงวันที่รายงาน (เป้า × วันที่ผ่านไป ÷ วันในเดือน)
          </p>
        </div>
      )}
    </Section>
  );
}
