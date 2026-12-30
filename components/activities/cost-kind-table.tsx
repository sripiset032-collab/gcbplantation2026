"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Landmark } from "lucide-react";
import { baht, num, pct } from "@/components/activities/act-format";
import { COST_KINDS, costKindOf, sumByKind, type CostByKind } from "@/lib/cost-kind";

interface Share {
  subPlotId: string | null;
  stageName: string | null;
  amount: number;
}
interface PlotRef {
  id: string;
  name: string;
  areaRai: number;
  plant: string;
}

const totalOf = (k: CostByKind) => k.planting + k.repair + k.operating;
const cell = (v: number) => (v > 0 ? baht(v) : <span className="text-[#CBD5E1]">–</span>);

/** Step 69: ต้นทุนรายแปลง แยก เงินลงทุน (เพาะปลูก / งานซ่อม) ออกจากค่าดำเนินงาน · ทุกแถวรวมกัน = ค่าใช้จ่ายกิจกรรมรวมด้านบน */
export function CostKindTable({ shares, plots }: { shares: Share[]; plots: PlotRef[] }) {
  const [all, setAll] = useState(false);
  const totals = useMemo(() => sumByKind(shares, (s) => s.stageName, (s) => s.amount), [shares]);
  const rows = useMemo(() => {
    const ref = new Map(plots.map((p) => [p.id, p]));
    const m = new Map<string, CostByKind>();
    for (const s of shares) {
      const k = s.subPlotId ?? "";
      const r = m.get(k) ?? { planting: 0, repair: 0, operating: 0 };
      r[costKindOf(s.stageName)] += s.amount;
      m.set(k, r);
    }
    return [...m.entries()]
      .map(([id, k]) => ({ id, k, plot: ref.get(id) ?? null }))
      .sort((a, b) => Number(!a.id) - Number(!b.id) || b.k.planting + b.k.repair - (a.k.planting + a.k.repair) || totalOf(b.k) - totalOf(a.k));
  }, [shares, plots]);
  const grand = totalOf(totals);
  const invest = totals.planting + totals.repair;
  const plotRows = rows.filter((r) => r.id);
  const common = rows.find((r) => !r.id);
  const shown = all ? plotRows : plotRows.slice(0, 15);

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white">
      <header className="border-b border-[#E2E8F0] px-4 py-3">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0F172A]">
          <Landmark className="size-5 text-[#007F5F]" aria-hidden /> ต้นทุนรายแปลง แยกเงินลงทุนกับค่าดำเนินงาน
        </h2>
        <p className="mt-0.5 text-xs text-[#64748B]">แยกตามขั้นตอนของบิล: เพาะปลูก และ งานซ่อม = เงินลงทุน · ที่เหลือ = ค่าดำเนินงาน (ไม่รวมค่าหญ้าอัตโนมัติ)</p>
      </header>
      <dl className="grid gap-px bg-[#E2E8F0] sm:grid-cols-4">
        <div className="bg-white px-4 py-3">
          <dt className="text-xs text-[#64748B]">เงินลงทุนรวม</dt>
          <dd className="text-lg font-bold text-[#0F172A] tabular-nums">{baht(invest)}</dd>
          <dd className="text-[11px] text-[#94A3B8]">{grand > 0 ? `${pct((invest / grand) * 100)} ของค่าใช้จ่ายกิจกรรม` : "ยังไม่มีค่าใช้จ่ายในช่วงนี้"}</dd>
        </div>
        {COST_KINDS.map((c) => (
          <div key={c.key} className="border-t-2 bg-white px-4 py-3" style={{ borderColor: c.color }}>
            <dt className="text-xs text-[#64748B]">{c.label}</dt>
            <dd className="text-lg font-bold text-[#0F172A] tabular-nums">{baht(totals[c.key])}</dd>
            <dd className="text-[11px] text-[#94A3B8]">{c.hint}</dd>
          </div>
        ))}
      </dl>
      {rows.length === 0 ? (
        <p className="p-8 text-center text-sm text-[#64748B]">ยังไม่มีค่าใช้จ่ายในช่วงนี้</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-[#F8FAF9] text-xs text-[#64748B]">
              <tr>
                <th className="px-3 py-2 text-left font-medium">แปลง</th>
                <th className="px-3 py-2 text-right font-medium">พื้นที่ (ไร่)</th>
                <th className="px-3 py-2 text-right font-medium">เพาะปลูก</th>
                <th className="px-3 py-2 text-right font-medium">เพาะปลูก/ไร่</th>
                <th className="px-3 py-2 text-right font-medium">งานซ่อม</th>
                <th className="px-3 py-2 text-right font-medium">รวมเงินลงทุน</th>
                <th className="px-3 py-2 text-right font-medium">ดำเนินงาน</th>
                <th className="px-3 py-2 text-right font-medium">รวมทั้งหมด</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-[#E2E8F0] hover:bg-[#F4F7F6]">
                  <td className="px-3 py-2 font-medium text-[#0F172A]">
                    <Link href={`/plots/${r.id}`} className="hover:underline">
                      {r.plot?.name ?? "แปลงอื่น"}
                    </Link>
                    {r.plot && <span className="block text-[11px] font-normal text-[#94A3B8]">{r.plot.plant}</span>}
                  </td>
                  <td className="px-3 py-2 text-right">{r.plot && r.plot.areaRai > 0 ? num(r.plot.areaRai) : "–"}</td>
                  <td className="px-3 py-2 text-right">{cell(r.k.planting)}</td>
                  <td className="px-3 py-2 text-right text-[#64748B]">{r.plot && r.plot.areaRai > 0 ? cell(r.k.planting / r.plot.areaRai) : "–"}</td>
                  <td className="px-3 py-2 text-right">{cell(r.k.repair)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-[#064E3B]">{cell(r.k.planting + r.k.repair)}</td>
                  <td className="px-3 py-2 text-right">{cell(r.k.operating)}</td>
                  <td className="px-3 py-2 text-right font-bold">{baht(totalOf(r.k))}</td>
                </tr>
              ))}
              {common && (
                <tr className="border-t border-amber-200 bg-amber-50/60 text-amber-900">
                  <td className="px-3 py-2 font-medium" colSpan={2}>
                    ส่วนกลาง Plant (ยังไม่ลงแปลง)
                  </td>
                  <td className="px-3 py-2 text-right">{cell(common.k.planting)}</td>
                  <td className="px-3 py-2 text-right">–</td>
                  <td className="px-3 py-2 text-right">{cell(common.k.repair)}</td>
                  <td className="px-3 py-2 text-right font-semibold">{cell(common.k.planting + common.k.repair)}</td>
                  <td className="px-3 py-2 text-right">{cell(common.k.operating)}</td>
                  <td className="px-3 py-2 text-right font-bold">{baht(totalOf(common.k))}</td>
                </tr>
              )}
              <tr className="border-t-2 border-[#CFE8DA] bg-[#E8F5EE] font-bold text-[#064E3B]">
                <td className="px-3 py-2" colSpan={2}>
                  รวม
                </td>
                <td className="px-3 py-2 text-right">{baht(totals.planting)}</td>
                <td />
                <td className="px-3 py-2 text-right">{baht(totals.repair)}</td>
                <td className="px-3 py-2 text-right">{baht(invest)}</td>
                <td className="px-3 py-2 text-right">{baht(totals.operating)}</td>
                <td className="px-3 py-2 text-right">{baht(grand)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {plotRows.length > 15 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="w-full border-t border-[#E2E8F0] py-2 text-sm font-medium text-[#007F5F] hover:bg-[#F4F7F6]">
          {all ? "ย่อ" : `ดูครบ ${plotRows.length} แปลง`}
        </button>
      )}
    </section>
  );
}
