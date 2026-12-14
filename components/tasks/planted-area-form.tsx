"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Search } from "lucide-react";
import { setPlantedRai } from "@/app/(app)/tasks/actions";
import { Button, FormActions, FormError, inputClass } from "@/components/ui/form";
import type { ScheduleSubPlot } from "@/lib/crop-tasks";

const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

/**
 * Step 36: rai actually planted per sub-plot (blank = whole area), so the plan knows what is left to plant
 * and a cut round is complete only when the planted rai has been cut.
 */
export function PlantedAreaForm({ subPlots, onDone }: { subPlots: ScheduleSubPlot[]; onDone: (message: string) => void }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(subPlots.map((s) => [s.id, s.plantedRai === null || s.plantedRai === undefined ? "" : String(s.plantedRai)])),
  );
  const [q, setQ] = useState("");
  const [onlyPartial, setOnlyPartial] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const changed = subPlots.filter((s) => (values[s.id] ?? "") !== (s.plantedRai === null || s.plantedRai === undefined ? "" : String(s.plantedRai)));
  const list = useMemo(
    () =>
      subPlots.filter((s) => {
        if (q && !`${s.source} ${s.name}`.toLowerCase().includes(q.toLowerCase())) return false;
        if (onlyPartial) {
          const v = values[s.id];
          return v !== "" && Number(v) < s.areaRai;
        }
        return true;
      }),
    [subPlots, q, onlyPartial, values],
  );
  const total = subPlots.reduce((t, s) => t + s.areaRai, 0);
  const plantedTotal = subPlots.reduce((t, s) => t + (values[s.id] === "" ? s.areaRai : Math.min(s.areaRai, Number(values[s.id]) || 0)), 0);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const rows = changed.map((s) => ({ id: s.id, planted_rai: values[s.id].trim() === "" ? null : Number(values[s.id]) }));
    if (rows.some((r) => r.planted_rai !== null && (!Number.isFinite(r.planted_rai) || r.planted_rai < 0))) return setError("ไร่ที่ปลูกต้องเป็นตัวเลข 0 ขึ้นไป");
    start(async () => {
      const r = await setPlantedRai(rows);
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone(`บันทึกพื้นที่ปลูกจริง ${r.saved} แปลงแล้ว`);
    });
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        ปลูกแล้ว <b className="text-slate-900">{rai(plantedTotal)}</b> / {rai(total)} ไร่ ({total ? Math.round((plantedTotal / total) * 100) : 0}%) · ช่องว่าง = ปลูกเต็มพื้นที่ ·
        รอบตัดจะนับว่าครบเมื่อตัดได้ 95% ของไร่ที่ปลูกจริง
      </p>
      {subPlots.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input aria-label="ค้นหาแปลง" className={clsx(inputClass, "pl-9")} placeholder="ค้นหาแปลง" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" className="size-4 accent-emerald-700" checked={onlyPartial} onChange={(e) => setOnlyPartial(e.target.checked)} /> เฉพาะที่ปลูกไม่เต็ม
          </label>
        </div>
      )}
      <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-slate-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left font-medium">แปลง</th>
              <th className="px-3 py-2 text-right font-medium">พื้นที่ (ไร่)</th>
              <th className="px-3 py-2 text-right font-medium">ปลูกจริง (ไร่)</th>
              <th className="px-3 py-2 text-right font-medium">% ปลูก</th>
              <th className="px-3 py-2 text-right font-medium">เหลือปลูก</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((s) => {
              const v = values[s.id] ?? "";
              const planted = v === "" ? s.areaRai : Math.min(s.areaRai, Number(v) || 0);
              const pct = s.areaRai ? Math.round((planted / s.areaRai) * 100) : null;
              const left = Math.max(0, s.areaRai - planted);
              return (
                <tr key={s.id}>
                  <td className="px-3 py-1.5">
                    <span className="font-medium text-slate-800">{s.name}</span>
                    <span className="block text-[11px] text-slate-500">{s.source}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{rai(s.areaRai)}</td>
                  <td className="px-3 py-1.5 text-right">
                    <input
                      aria-label={`ไร่ที่ปลูกจริง ${s.name}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className={clsx(inputClass, "ml-auto w-24 py-1.5 text-right")}
                      placeholder="เต็ม"
                      value={v}
                      onChange={(e) => setValues((m) => ({ ...m, [s.id]: e.target.value }))}
                    />
                  </td>
                  <td className={clsx("px-3 py-1.5 text-right tabular-nums", pct !== null && pct < 100 ? "font-semibold text-[#D97706]" : "text-emerald-700")}>{pct === null ? "N/A" : `${pct}%`}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{left > 0.004 ? rai(left) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <FormError message={error} />
      <FormActions>
        <Button type="submit" pending={pending} disabled={!changed.length}>
          บันทึก {changed.length ? `(${changed.length} แปลง)` : ""}
        </Button>
      </FormActions>
    </form>
  );
}
