"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Search } from "lucide-react";
import { recordCut, setPlantingDate, setPlantingPlan } from "@/app/(app)/tasks/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import type { ScheduleSubPlot } from "@/lib/crop-tasks";
import { formatThaiShortDate } from "@/lib/format";

export function PlantingDateForm({
  subPlots,
  today,
  initialIds,
  mode = "plant",
  cutTaskNames = [],
  canOldPlots = false,
  onDone,
}: {
  subPlots: ScheduleSubPlot[];
  today: string;
  initialIds?: string[];
  /** "cut" = record a harvest cut instead of the planting date */
  mode?: "plant" | "cut" | "plan";
  cutTaskNames?: string[];
  /** step 34: "แปลงเก่า" option (month only + last cut from deliveries) */
  canOldPlots?: boolean;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const cut = mode === "cut";
  const plan = mode === "plan";
  const [old, setOld] = useState(false);
  const [month, setMonth] = useState(today.slice(0, 7));
  const sources = useMemo(() => [...new Set(subPlots.map((s) => s.source))], [subPlots]);
  const [source, setSource] = useState(sources.length === 1 ? sources[0] : "");
  const [query, setQuery] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(!cut && !plan && !initialIds?.length);
  const [date, setDate] = useState(today);
  const [skipPast, setSkipPast] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialIds ?? []));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const visible = subPlots.filter(
    (s) =>
      (!source || s.source === source) &&
      (!onlyEmpty || !s.plantingDate || selected.has(s.id)) &&
      (!query.trim() || s.name.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const chosen = subPlots.filter((s) => selected.has(s.id));
  const plantDate = old ? `${month}-01` : date;
  const replacing = cut || plan ? 0 : chosen.filter((s) => s.plantingDate && s.plantingDate !== plantDate).length;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save(clear: boolean) {
    setError(null);
    start(async () => {
      if (cut) {
        const r = await recordCut([...selected], clear ? null : date);
        if (!r.ok) return setError(r.error);
        router.refresh();
        return onDone(
          clear
            ? `ล้างวันตัดแล้ว ${r.saved} แปลง ปฏิทินกลับไปนับจากวันเพาะปลูก`
            : `บันทึกการตัด ${formatThaiShortDate(date)} แล้ว ${r.saved} แปลง เริ่มรอบใหม่จากวันตัด`,
        );
      }
      if (plan) {
        const r = await setPlantingPlan([...selected], clear ? null : date);
        if (!r.ok) return setError(r.error);
        router.refresh();
        return onDone(clear ? `ล้างแผนปลูกแล้ว ${r.saved} แปลง` : `ตั้งแผนปลูก ${formatThaiShortDate(date)} แล้ว ${r.saved} แปลง งาน “ปลูกตามแผน” ขึ้นในปฏิทินแล้ว`);
      }
      if (old && !/^\d{4}-\d{2}$/.test(month)) return setError("กรุณาเลือกเดือนที่ปลูก");
      const r = await setPlantingDate([...selected], clear ? null : plantDate, old || (plantDate < today && skipPast), old ? { approx: true, fillCuts: true } : {});
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone(
        clear
          ? `ล้างวันเพาะปลูกแล้ว ${r.saved} แปลง`
          : old
            ? `ตั้งแปลงเก่า (ปลูกประมาณ ${formatThaiShortDate(plantDate)}) แล้ว ${r.saved} แปลง${r.cuts ? ` · ดึงวันตัดล่าสุดจากใบส่งมอบ/การเก็บเกี่ยวให้ ${r.cuts} แปลง ปฏิทินนับจากวันตัด` : " · ยังไม่พบประวัติการตัด กด “บันทึกการตัด” ใส่วันตัดล่าสุดได้"}`
            : `ตั้งวันเพาะปลูก ${formatThaiShortDate(date)} แล้ว ${r.saved} แปลง ระบบสร้างตารางงานให้แล้ว${r.skipped ? ` (ข้ามงานที่เลยช่วงไปแล้ว ${r.skipped} รายการ)` : ""}`,
      );
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
      className="space-y-5"
    >
      {mode === "plant" && canOldPlots && (
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="ชนิดแปลง">
          {[
            [false, "แปลงปลูกใหม่ (รู้วันปลูก)"],
            [true, "แปลงเก่า (ไม่ทราบวันแน่ชัด)"],
          ].map(([v, label]) => (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={old === v}
              onClick={() => setOld(v as boolean)}
              className={clsx("rounded-lg px-3 py-2 text-sm font-medium", old === v ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600")}
            >
              {label as string}
            </button>
          ))}
        </div>
      )}

      {old ? (
        <Field
          label="ปลูกประมาณเดือน"
          htmlFor="plant-month"
          required
          hint="ไม่ต้องรู้วันที่แน่นอน · ระบบข้ามงานช่วงต้นให้ และดึงวันตัดล่าสุดจากใบส่งมอบ/กิจกรรมเก็บเกี่ยว ปฏิทินจะนับจากวันตัด (เจียนตอ รดน้ำ ใส่ปุ๋ยหลังตัด ตัดรอบถัดไป)"
        >
          <input id="plant-month" type="month" max={today.slice(0, 7)} className={inputClass} value={month} onChange={(e) => setMonth(e.target.value)} required />
        </Field>
      ) : (
      <Field
        label={cut ? "วันที่ตัด" : plan ? "วันแผนปลูก" : "วันเพาะปลูก"}
        htmlFor="plant-date"
        required
        hint={
          cut
            ? `งานที่วนหลังตัด: ${cutTaskNames.join(", ") || "ยังไม่ได้เลือก"} (นับวันจากวันตัด)`
            : plan
              ? "ใช้กับแปลงที่ยังไม่ได้ปลูก · ทำได้ภายใน 7 วันหลังวันแผน เกินนั้นจะขึ้นว่าเลยแผน"
              : "งานทุกอย่างนับวันจากวันนี้ เช่น รดน้ำครั้งที่ 2 = วันที่ 3 หลังปลูก"
        }
      >
        <input id="plant-date" type="date" max={cut ? today : undefined} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} required />
      </Field>
      )}

      {!cut && !plan && !old && date < today && (
        <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 size-4 accent-emerald-700" checked={skipPast} onChange={(e) => setSkipPast(e.target.checked)} />
          <span>
            ข้ามงานที่เลยช่วงทำไปแล้ว
            <span className="block text-xs text-slate-500">เหมาะกับแปลงที่ปลูกไปนานแล้ว จะได้ไม่ขึ้นว่าเลยกำหนดเป็นร้อยงาน (ภายหลังยังกดบันทึกย้อนหลังได้)</span>
          </span>
        </label>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">
          เลือกแปลงย่อย <span className="text-slate-500">(เลือกแล้ว {selected.size} แปลง)</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
          {sources.length > 1 && (
            <select aria-label="Source" className={inputClass} value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">ทุก Source</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input aria-label="ค้นหาแปลง" className={clsx(inputClass, "pl-9")} placeholder="ค้นหา เช่น A1 หรือ S12" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {cut || plan ? (
            <span className="text-slate-500">{cut ? "แสดงเฉพาะแปลงที่มีวันเพาะปลูกแล้ว" : "แสดงเฉพาะแปลงที่ยังไม่ได้ปลูก"}</span>
          ) : (
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <input type="checkbox" className="accent-emerald-700" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} />
              แสดงเฉพาะแปลงที่ยังไม่มีวันปลูก
            </label>
          )}
          <div className="flex gap-1">
            <button
              type="button"
              className="rounded px-2 py-1 text-emerald-700 hover:bg-emerald-50"
              onClick={() => setSelected((prev) => new Set([...prev, ...visible.map((s) => s.id)]))}
            >
              เลือกทั้งหมดที่แสดง ({visible.length})
            </button>
            <button type="button" className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100" onClick={() => setSelected(new Set())}>
              ล้าง
            </button>
          </div>
        </div>
        <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">ไม่พบแปลงย่อย</li>}
          {visible.map((s) => (
            <li key={s.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <input type="checkbox" className="size-4 accent-emerald-700" checked={selected.has(s.id)} onChange={() => toggle(s.id)} />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{s.name}</span>
                <span className="shrink-0 text-xs text-slate-500">
                  {sources.length > 1 && `${s.source} · `}
                  {s.areaRai.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่
                </span>
                {cut ? (
                  <span className={clsx("w-24 shrink-0 text-right text-xs", s.lastCutDate ? "text-orange-700" : "text-slate-400")}>
                    {s.lastCutDate ? `ตัด ${formatThaiShortDate(s.lastCutDate)}` : "ยังไม่เคยตัด"}
                  </span>
                ) : plan ? (
                  <span className={clsx("w-24 shrink-0 text-right text-xs", s.planDate ? "text-green-700" : "text-slate-400")}>
                    {s.planDate ? `แผน ${formatThaiShortDate(s.planDate)}` : "ยังไม่มีแผน"}
                  </span>
                ) : (
                  <span className={clsx("w-24 shrink-0 text-right text-xs", s.plantingDate ? "text-emerald-700" : "text-slate-400")}>
                    {s.plantingDate ? `${s.plantingApprox ? "~" : ""}${formatThaiShortDate(s.plantingDate)}` : "ยังไม่ตั้ง"}
                  </span>
                )}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {replacing > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {replacing} แปลงมีวันปลูกอยู่แล้ว ถ้าเปลี่ยน จะนับเป็นรอบปลูกใหม่ งานที่บันทึกไว้ของรอบเดิมจะไม่แสดงในปฏิทิน (ข้อมูลยังเก็บไว้)
        </p>
      )}

      <FormError message={error} />

      <FormActions>
        {chosen.some((s) => (cut ? s.lastCutDate : plan ? s.planDate : s.plantingDate)) && (
          <Button type="button" variant="ghost" className="sm:mr-auto" disabled={pending} onClick={() => save(true)}>
            {cut ? "ล้างวันตัด" : plan ? "ล้างแผนปลูก" : "ล้างวันเพาะปลูก"}
          </Button>
        )}
        <Button type="submit" pending={pending} disabled={selected.size === 0}>
          {cut ? "บันทึกการตัด" : plan ? "ตั้งแผนปลูก" : old ? "ตั้งเป็นแปลงเก่า" : "ตั้งวันเพาะปลูก"} {selected.size} แปลง
        </Button>
      </FormActions>
    </form>
  );
}
