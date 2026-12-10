"use client";

import { useMemo, useState } from "react";
import { Droplets, Plus } from "lucide-react";
import { PlotLink } from "@/components/plots/plot-link";
import { inputClass } from "@/components/ui/form";
import type { PlantGroup } from "@/lib/activities";
import { formatThaiShortDate } from "@/lib/format";
import type { WateringStatus } from "@/lib/watering";

const fmt = (x: number) => x.toLocaleString("th-TH", { maximumFractionDigits: 2 });

/** Step 24c: ให้น้ำครบทุกไร่หรือยัง (รอบปัจจุบันของแต่ละแปลง) */
export function WateringPanel({
  groups,
  status,
  canLog,
  onLog,
}: {
  groups: PlantGroup[];
  status: Map<string, WateringStatus>;
  canLog: (plantId: string) => boolean;
  onLog: (plantId: string, subPlotId: string, remainingRai: number) => void;
}) {
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [search, setSearch] = useState("");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.flatMap((g) =>
      g.subPlots
        .filter((sp) => !q || sp.name.toLowerCase().includes(q))
        .map((sp) => {
          const s = status.get(sp.id);
          const area = sp.areaRai;
          const current = s?.currentRai ?? 0;
          const remaining = Math.max(0, Math.round((area - current) * 100) / 100);
          const inProgress = current > 0;
          return { plantId: g.id, plantName: g.name, sp, s, area, current, remaining, inProgress };
        })
        .filter((r) => !onlyOpen || r.inProgress),
    );
  }, [groups, status, onlyOpen, search]);

  const openCount = rows.filter((r) => r.inProgress).length;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Droplets className="size-5 text-sky-600" aria-hidden /> การให้น้ำ (ต้องครบทุกไร่ของแปลง)
          </h2>
          <p className="text-sm text-slate-500">
            นับจากกิจกรรมที่ชื่อมีคำว่า “ให้น้ำ” หรือ “รดน้ำ” · ไร่ที่ให้น้ำสะสมจนครบพื้นที่แปลง = ครบ 1 รอบ แล้วเริ่มนับรอบใหม่
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="ค้นหาแปลง" placeholder="ค้นหาแปลง" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} h-9 w-40`} />
          <label className="flex items-center gap-1.5 text-sm text-slate-700">
            <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} className="size-4 accent-sky-600" />
            เฉพาะที่ให้น้ำยังไม่ครบ{openCount ? ` (${openCount})` : ""}
          </label>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">ไม่มีแปลงที่ตรงเงื่อนไข</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left font-medium">แปลง</th>
                <th className="px-3 py-2 text-left font-medium">รอบปัจจุบัน (ให้แล้ว / ทั้งแปลง)</th>
                <th className="px-3 py-2 text-left font-medium">ให้น้ำล่าสุด</th>
                <th className="px-3 py-2 text-left font-medium">ครบรอบล่าสุด</th>
                <th className="px-3 py-2 text-right font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const pct = r.area > 0 ? Math.min(100, (r.current / r.area) * 100) : 0;
                return (
                  <tr key={r.sp.id} className={r.inProgress ? "bg-sky-50/40" : undefined}>
                    <td className="px-3 py-2">
                      <PlotLink id={r.sp.id} name={r.sp.name} className="font-medium" />
                      {groups.length > 1 && <p className="text-xs text-slate-500">{r.plantName}</p>}
                    </td>
                    <td className="px-3 py-2">
                      {r.area > 0 ? (
                        <>
                          <p className="tabular-nums">
                            {fmt(r.current)} / {fmt(r.area)} ไร่
                            {r.inProgress ? <span className="ml-1 font-medium text-amber-700">เหลือ {fmt(r.remaining)} ไร่</span> : <span className="ml-1 text-slate-400">ยังไม่เริ่มรอบใหม่</span>}
                          </p>
                          <span className="mt-1 block h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">ยังไม่ได้ใส่พื้นที่แปลง</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{r.s?.lastDate ? formatThaiShortDate(r.s.lastDate) : "–"}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {r.s?.lastCompleteDate ? `${formatThaiShortDate(r.s.lastCompleteDate)} (${r.s.completedRounds} รอบ)` : "–"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canLog(r.plantId) && (
                        <button
                          type="button"
                          onClick={() => onLog(r.plantId, r.sp.id, r.inProgress ? r.remaining : r.area)}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <Plus className="size-3.5" aria-hidden /> บันทึกให้น้ำ
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
