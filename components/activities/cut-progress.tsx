"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Scissors } from "lucide-react";
import { PlotLink } from "@/components/plots/plot-link";
import { inputClass } from "@/components/ui/form";
import type { CutLogRow } from "@/lib/activities";
import { formatThaiShortDate } from "@/lib/format";

const t2 = (x: number) => x.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (x: number) => x.toLocaleString("th-TH", { maximumFractionDigits: 2 });

function shiftDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Step 24: ความคืบหน้าการตัด จากการบันทึกส่งมอบ (วันที่ตัด · ตัน · ไร่ · Yield ตัน/ไร่)
 * ไร่ที่ตัดใส่ในฟอร์มส่งมอบ (ภายใน ไม่แสดงในใบส่งสินค้า)
 */
export function CutProgress({ rows, today }: { rows: CutLogRow[]; today: string }) {
  const [from, setFrom] = useState(shiftDays(today, -60));
  const [to, setTo] = useState(today);
  const [view, setView] = useState<"plot" | "date">("plot");

  const inRange = useMemo(() => rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to)), [rows, from, to]);

  const byPlot = useMemo(() => {
    const m = new Map<string, { id: string; name: string; area: number; tons: number; tonsWithRai: number; rai: number; trips: number; last: string; est: boolean }>();
    for (const r of inRange) {
      const x = m.get(r.subPlotId) ?? { id: r.subPlotId, name: r.subPlotName, area: r.areaRai, tons: 0, tonsWithRai: 0, rai: 0, trips: 0, last: "", est: false };
      x.tons += r.tons;
      x.trips += 1;
      if (r.tonsEstimated) x.est = true;
      if (r.rai != null) {
        x.rai += r.rai;
        x.tonsWithRai += r.tons;
      }
      if (r.date > x.last) x.last = r.date;
      m.set(r.subPlotId, x);
    }
    return [...m.values()].sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name, "th", { numeric: true }));
  }, [inRange]);

  const byDate = useMemo(() => {
    const m = new Map<string, { date: string; rows: CutLogRow[] }>();
    for (const r of inRange) {
      const x = m.get(r.date) ?? { date: r.date, rows: [] };
      x.rows.push(r);
      m.set(r.date, x);
    }
    return [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [inRange]);

  const total = inRange.reduce(
    (a, r) => ({ tons: a.tons + r.tons, rai: a.rai + (r.rai ?? 0), tonsWithRai: a.tonsWithRai + (r.rai != null ? r.tons : 0) }),
    { tons: 0, rai: 0, tonsWithRai: 0 },
  );
  const missingRai = inRange.filter((r) => r.rai == null).length;

  return (
    <section aria-labelledby="cut-progress-title" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="cut-progress-title" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Scissors className="size-5 text-emerald-700" aria-hidden /> ความคืบหน้าการตัด (จากการส่งมอบ)
          </h2>
          <p className="text-sm text-slate-500">วันที่ตัด · ตัน · ไร่ที่ตัด · Yield ตัน/ไร่ — ใส่จำนวนไร่ได้ในฟอร์ม “บันทึกการส่งมอบ”</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
          <input type="date" aria-label="ตั้งแต่วันที่" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} h-9 w-auto`} />
          <span>ถึง</span>
          <input type="date" aria-label="ถึงวันที่" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} h-9 w-auto`} />
          <div role="tablist" className="inline-flex rounded-lg border border-slate-300 p-0.5">
            {(
              [
                ["plot", "รายแปลง"],
                ["date", "รายวัน"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={view === k}
                onClick={() => setView(k)}
                className={view === k ? "rounded-md bg-emerald-700 px-3 py-1 text-white" : "rounded-md px-3 py-1 text-slate-600 hover:bg-slate-100"}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat label="ตันที่ตัด/ส่ง" value={`${t2(total.tons)} ตัน`} />
        <Stat label="ไร่ที่ตัด" value={`${r2(total.rai)} ไร่`} />
        <Stat label="Yield เฉลี่ย" value={total.rai > 0 ? `${r2(total.tonsWithRai / total.rai)} ตัน/ไร่` : "–"} highlight />
        <Stat label="รายการที่ยังไม่ใส่ไร่" value={`${missingRai} รายการ`} />
      </dl>

      {inRange.some((r) => r.tonsEstimated) && (
        <p className="text-xs text-amber-800">≈ = ใบส่งมอบไม่ได้แยกตันรายแปลง ระบบแบ่งน้ำหนักรวมให้โดยประมาณ (ยอดรวมเป็นน้ำหนักจริง)</p>
      )}

      {inRange.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">ไม่มีการส่งมอบในช่วงวันที่นี้</p>
      ) : view === "plot" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left font-medium">แปลง</th>
                <th className="px-3 py-2 text-left font-medium">ตัดล่าสุด</th>
                <th className="px-3 py-2 text-right font-medium">เที่ยว</th>
                <th className="px-3 py-2 text-right font-medium">ตัน</th>
                <th className="px-3 py-2 text-right font-medium">ไร่ที่ตัด / พื้นที่</th>
                <th className="px-3 py-2 text-right font-medium">Yield ตัน/ไร่</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {byPlot.map((p) => {
                const pct = p.area > 0 ? Math.min(100, (p.rai / p.area) * 100) : 0;
                return (
                  <tr key={p.id}>
                    <td className="px-3 py-2">
                      <PlotLink id={p.id} name={p.name} className="font-medium" />
                    </td>
                    <td className="px-3 py-2 text-slate-600">{formatThaiShortDate(p.last)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.trips}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.est && "≈ "}{t2(p.tons)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {p.rai > 0 ? r2(p.rai) : "–"} / {r2(p.area)}
                      {p.area > 0 && p.rai > 0 && (
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <span className="block h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-800 tabular-nums">{p.rai > 0 ? `${p.est ? "≈ " : ""}${r2(p.tonsWithRai / p.rai)}` : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {byDate.map((d) => {
            const tons = d.rows.reduce((a, r) => a + r.tons, 0);
            const rai = d.rows.reduce((a, r) => a + (r.rai ?? 0), 0);
            const tonsWithRai = d.rows.reduce((a, r) => a + (r.rai != null ? r.tons : 0), 0);
            return (
              <li key={d.date} className="space-y-1 px-3 py-2.5">
                <p className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-slate-900">วันที่ตัด {formatThaiShortDate(d.date)}</span>
                  <span className="text-sm tabular-nums text-slate-700">
                    {t2(tons)} ตัน · {rai > 0 ? `${r2(rai)} ไร่ · ` : ""}
                    <b className="text-emerald-800">{rai > 0 ? `${r2(tonsWithRai / rai)} ตัน/ไร่` : "ยังไม่ใส่ไร่"}</b>
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  {d.rows.map((r, i) => (
                    <span key={`${r.deliveryId}-${r.subPlotId}`}>
                      {i > 0 && " · "}
                      <PlotLink id={r.subPlotId} name={r.subPlotName} /> {r.tonsEstimated && "≈ "}{t2(r.tons)} ตัน{r.rai != null ? ` / ${r2(r.rai)} ไร่` : ""} (
                      <Link href={`/deliveries?focus=${r.deliveryId}`} className="underline decoration-dashed underline-offset-2 hover:text-emerald-700">
                        {r.dnNumber}
                      </Link>
                      )
                    </span>
                  ))}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-lg bg-emerald-50 px-3 py-2" : "rounded-lg bg-slate-50 px-3 py-2"}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={highlight ? "font-semibold text-emerald-900 tabular-nums" : "font-semibold text-slate-900 tabular-nums"}>{value}</dd>
    </div>
  );
}
