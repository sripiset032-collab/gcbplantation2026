"use client";

/* eslint-disable @next/next/no-img-element -- report photos come from Supabase Storage */
import { workArea } from "@/lib/crop-tasks";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Camera, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import { submitTaskReport, type ReportExtraInput, type ReportPlotInput } from "@/app/(app)/tasks/report-actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { ReportCostPicker } from "@/components/tasks/report-cost-picker";
import { WorkAreaPicker } from "@/components/activities/work-area-picker";
import { DelayCausePicker } from "@/components/tasks/delay-cause";
import { QUESTION } from "@/components/tasks/task-record-form";
import { windowLabel } from "@/components/tasks/task-ui";
import type { ScheduledTask, ScheduleSubPlot } from "@/lib/crop-tasks";
import { addDays } from "@/lib/crop-tasks";
import { formatThaiShortDate } from "@/lib/format";
import { compressImage } from "@/lib/image-compression";
import { uploadEvidence } from "@/lib/storage";
import { PHOTO_STAGE_LABEL, RESULT_LABEL, type PhotoStage, type ReportPhoto, type ReportResult } from "@/lib/task-reports";

const RESULTS: ReportResult[] = ["done", "partial", "moved", "skipped"];
const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

type PlotState = ReportPlotInput & { areaDrawn: number | null };

/**
 * Report actual vs plan for one task (one or many plots), with photos, circles drawn on the map
 * and work done outside the plan. With no tasks it reports only work outside the plan.
 */
export function TaskReportForm({
  tasks,
  today,
  subPlots,
  plants,
  onDone,
}: {
  tasks: ScheduledTask[];
  today: string;
  /** plots the user can write (for work outside the plan) */
  subPlots: ScheduleSubPlot[];
  plants: { id: string; name: string }[];
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const first = tasks[0] ?? null;
  const kind = first?.template.kind ?? null;
  const q = kind ? QUESTION[kind] : undefined;

  const [date, setDate] = useState(today);
  const [timeRange, setTimeRange] = useState("");
  const [workers, setWorkers] = useState("");
  const [hours, setHours] = useState("");
  const [answer, setAnswer] = useState<"" | "yes" | "no">("");
  const [kg, setKg] = useState("");
  const [measure, setMeasure] = useState({ d: "", h: "", s: "" });
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<ReportPhoto[]>([]);
  const [plots, setPlots] = useState<PlotState[]>(() =>
    tasks.map((t) => ({ sub_plot_id: t.subPlot.id, result: "done", actual_rai: (t.template.kind === "cut" && t.subPlot.cutProgress ? Math.max(0, workArea(t.subPlot) - t.subPlot.cutProgress.rai) : workArea(t.subPlot)) || null, moved_to: null, work_areas: [], note: "", delay_cause: "", areaDrawn: null })),
  );
  const [extras, setExtras] = useState<(ReportExtraInput & { key: number })[]>(() => (tasks.length ? [] : [newExtra(0)]));
  const [expenseIds, setExpenseIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function newExtra(key: number): ReportExtraInput & { key: number } {
    return { key, task_name: "", sub_plot_id: "", plant_id: plants[0]?.id ?? "", time_range: "", workers: null, note: "", photos: [] };
  }

  const setPlot = (id: string, patch: Partial<PlotState>) =>
    setPlots((ps) => ps.map((p) => (p.sub_plot_id === id ? { ...p, ...patch } : p)));

  const planArea = tasks.reduce((s, t) => s + workArea(t.subPlot), 0);
  const actualArea = plots.reduce((s, p) => s + (p.result === "moved" || p.result === "skipped" ? 0 : p.actual_rai ?? 0), 0);
  const needsCalendar = plots.some((p) => p.result === "done" || p.result === "partial");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (needsCalendar && q && !answer) return setError(`กรุณาเลือก: ${q.label}`);
    const noCause = plots.find((p) => p.result !== "done" && !p.delay_cause);
    if (noCause) return setError("กรุณาเลือกว่าติดปัญหาอะไร สำหรับแปลงที่ทำไม่ได้ตามแผน");
    start(async () => {
      const r = await submitTaskReport({
        report_date: date,
        template_code: first?.template.code ?? "",
        plots: plots.map((p) => ({ sub_plot_id: p.sub_plot_id, result: p.result, actual_rai: p.actual_rai, moved_to: p.moved_to, work_areas: p.work_areas, note: p.note, delay_cause: p.result === "done" ? undefined : p.delay_cause ?? "" })),
        time_range: timeRange,
        workers: workers.trim() ? Math.round(Number(workers)) : null,
        hours,
        answer,
        amount_kg: kg,
        stem_diameter_cm: measure.d,
        stem_height_cm: measure.h,
        stems_per_clump: measure.s,
        note,
        photos,
        extras: extras.map((x) => ({ ...x, key: undefined }) as unknown as ReportExtraInput),
        expense_ids: expenseIds,
      });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone(r.message ?? "ส่งรายงานแล้ว");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {first && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          แผน: {tasks.length} แปลง · {rai(planArea)} ไร่ · ครบกำหนด {formatThaiShortDate(first.dueDate)} · ทำได้ {windowLabel(first)}
          {first.assignment && <> · มอบหมายให้ {first.assignment.assigneeName}</>}
          {first.assignment?.note && <span className="block text-xs text-sky-700">ข้อความ: {first.assignment.note}</span>}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="วันที่ทำ" htmlFor="rp-date" required>
          <input id="rp-date" type="date" max={today} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="ช่วงเวลา" htmlFor="rp-time">
          <input id="rp-time" className={inputClass} value={timeRange} onChange={(e) => setTimeRange(e.target.value)} placeholder="08.00–12.00" />
        </Field>
        <Field label="จำนวนคน" htmlFor="rp-workers">
          <input id="rp-workers" type="number" inputMode="numeric" min="0" className={inputClass} value={workers} onChange={(e) => setWorkers(e.target.value)} />
        </Field>
        {kind === "water" && (
          <Field label="ชั่วโมงให้น้ำ (ถ้ามี)" htmlFor="rp-hours">
            <input id="rp-hours" type="number" inputMode="decimal" step="0.25" min="0" max="48" className={inputClass} value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        )}
      </div>

      {plots.map((p) => {
        const t = tasks.find((x) => x.subPlot.id === p.sub_plot_id)!;
        return (
          <fieldset key={p.sub_plot_id} className="space-y-2.5 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">
              {t.subPlot.name} <span className="font-normal text-slate-500">· แผน {rai(workArea(t.subPlot))} ไร่</span>
            </legend>
            <div className="grid grid-cols-4 gap-1.5">
              {RESULTS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() =>
                    setPlot(p.sub_plot_id, {
                      result: r,
                      moved_to: r === "moved" ? p.moved_to ?? addDays(date, 1) : r === "partial" ? p.moved_to : null,
                    })
                  }
                  className={clsx(
                    "rounded-lg border px-1 py-2 text-xs font-medium transition sm:text-sm",
                    p.result === r
                      ? r === "done"
                        ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                        : r === "skipped"
                          ? "border-slate-500 bg-slate-100 text-slate-800"
                          : "border-amber-500 bg-amber-50 text-amber-900"
                      : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  {RESULT_LABEL[r]}
                </button>
              ))}
            </div>
            {(p.result === "done" || p.result === "partial") && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-1.5">
                  ทำจริง
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    aria-label={`ไร่ที่ทำจริง ${t.subPlot.name}`}
                    className={clsx(inputClass, "w-24 py-1.5")}
                    value={p.actual_rai ?? ""}
                    onChange={(e) => setPlot(p.sub_plot_id, { actual_rai: e.target.value === "" ? null : Number(e.target.value) })}
                  />
                  ไร่
                </label>
                <span className="text-xs">
                  <WorkAreaPicker
                    subPlotId={p.sub_plot_id}
                    plotName={t.subPlot.name}
                    groupId={null}
                    circles={p.work_areas}
                    areaRai={p.areaDrawn}
                    defaultShape={t.template.kind === "cut" ? "rect" : undefined}
                    onChange={(circles, area, useAsRai) =>
                      setPlot(p.sub_plot_id, { work_areas: circles, areaDrawn: area, ...(useAsRai ? { actual_rai: Math.round(area * 100) / 100 } : {}) })
                    }
                  />
                </span>
              </div>
            )}
            {(p.result === "moved" || p.result === "partial") && (
              <div className="grid grid-cols-2 gap-2">
                <Field label={p.result === "moved" ? "ยกไปวันที่" : "ส่วนที่เหลือทำวันที่"} htmlFor={`mv-${p.sub_plot_id}`} required={p.result === "moved"}>
                  <input id={`mv-${p.sub_plot_id}`} type="date" min={addDays(date, 1)} className={inputClass} value={p.moved_to ?? ""} onChange={(e) => setPlot(p.sub_plot_id, { moved_to: e.target.value || null })} />
                </Field>
                <Field label="รายละเอียดปัญหา" htmlFor={`why-${p.sub_plot_id}`}>
                  <input id={`why-${p.sub_plot_id}`} className={inputClass} value={p.note} onChange={(e) => setPlot(p.sub_plot_id, { note: e.target.value })} placeholder="เช่น รถตัดสายพานขาด รออะไหล่" />
                </Field>
              </div>
            )}
            {p.result === "skipped" && (
              <input aria-label="รายละเอียดปัญหา" className={inputClass} value={p.note} onChange={(e) => setPlot(p.sub_plot_id, { note: e.target.value })} placeholder="รายละเอียดปัญหา / เหตุผลที่ไม่ทำ" />
            )}
            {p.result !== "done" && <DelayCausePicker value={p.delay_cause ?? ""} onChange={(v) => setPlot(p.sub_plot_id, { delay_cause: v })} />}
          </fieldset>
        );
      })}

      {tasks.length > 1 && (
        <p className="text-sm text-slate-600">
          รวมทำจริง <b className="text-slate-900">{rai(actualArea)}</b> / แผน {rai(planArea)} ไร่ ({planArea ? Math.round((actualArea / planArea) * 100) : 0}%)
        </p>
      )}

      {q && needsCalendar && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">
            {q.label}
            <span className="ml-0.5 text-rose-600">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {(["yes", "no"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAnswer(v)}
                className={clsx(
                  "rounded-lg border px-3 py-2.5 text-sm font-medium",
                  answer === v ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-300 bg-white text-slate-600",
                )}
              >
                {v === "yes" ? q.yes : q.no}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {kind === "fertilizer" && answer === "yes" && (
        <Field label="ปริมาณปุ๋ยที่ใส่ (กก. รวม)" htmlFor="rp-kg">
          <input id="rp-kg" type="number" inputMode="decimal" min="0" className={inputClass} value={kg} onChange={(e) => setKg(e.target.value)} />
        </Field>
      )}
      {kind === "harvest_check" && needsCalendar && (
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["d", "ขนาดลำต้น (ซม.)"],
              ["h", "ความสูง (ซม.)"],
              ["s", "ต้น/กอ"],
            ] as const
          ).map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`rp-m-${k}`}>
              <input id={`rp-m-${k}`} type="number" inputMode="decimal" min="0" className={inputClass} value={measure[k]} onChange={(e) => setMeasure((m) => ({ ...m, [k]: e.target.value }))} />
            </Field>
          ))}
        </div>
      )}

      {first && (
        <>
          <PhotoPicker label="รูปภาพ (ก่อน / ระหว่าง / หลัง)" photos={photos} onChange={setPhotos} onError={setError} />
          <Field label="หมายเหตุ" htmlFor="rp-note">
            <textarea id="rp-note" rows={2} maxLength={500} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <ReportCostPicker
            subPlots={tasks.map((t) => ({ id: t.subPlot.id, name: t.subPlot.name }))}
            date={date}
            value={expenseIds}
            onChange={setExpenseIds}
            disabledReason={kind === "cut" ? "งานตัด: ต้นทุนผูกกับใบส่งมอบ/กิจกรรมเก็บเกี่ยวอยู่แล้ว (ไม่ผูกซ้ำที่นี่)" : !needsCalendar ? "ผูกบิลได้เมื่อมีแปลงที่ทำแล้ว (ตามแผน / ทำบางส่วน)" : undefined}
          />
        </>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">งานนอกแผน</h3>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-violet-700 hover:bg-violet-50"
            onClick={() => setExtras((xs) => [...xs, newExtra(Date.now())])}
          >
            <Plus className="size-4" aria-hidden /> เพิ่มงานนอกแผน
          </button>
        </div>
        {extras.map((x) => {
          const set = (patch: Partial<ReportExtraInput>) => setExtras((xs) => xs.map((y) => (y.key === x.key ? { ...y, ...patch } : y)));
          return (
            <div key={x.key} className="space-y-2 rounded-xl border border-dashed border-violet-300 bg-violet-50/40 p-3">
              <div className="flex gap-2">
                <input aria-label="งานที่ทำ" className={inputClass} value={x.task_name} onChange={(e) => set({ task_name: e.target.value })} placeholder="งานที่ทำ เช่น เปลี่ยนคลัชรถช็อป" />
                <button type="button" aria-label="ลบงานนี้" className="shrink-0 rounded-lg px-2 text-slate-400 hover:bg-white hover:text-rose-600" onClick={() => setExtras((xs) => xs.filter((y) => y.key !== x.key))}>
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <select
                  aria-label="แปลง"
                  className={clsx(inputClass, "col-span-2 sm:col-span-1")}
                  value={x.sub_plot_id || `plant:${x.plant_id}`}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith("plant:")) set({ sub_plot_id: "", plant_id: v.slice(6) });
                    else set({ sub_plot_id: v, plant_id: subPlots.find((s) => s.id === v)?.plantId ?? x.plant_id });
                  }}
                >
                  {plants.map((p) => (
                    <option key={p.id} value={`plant:${p.id}`}>
                      ไม่ระบุแปลง · {p.name}
                    </option>
                  ))}
                  {subPlots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.source} · {s.name}
                    </option>
                  ))}
                </select>
                <input aria-label="ช่วงเวลา" className={inputClass} value={x.time_range} onChange={(e) => set({ time_range: e.target.value })} placeholder="ช่วงเวลา" />
                <input aria-label="จำนวนคน" type="number" min="0" inputMode="numeric" className={inputClass} value={x.workers ?? ""} onChange={(e) => set({ workers: e.target.value === "" ? null : Math.round(Number(e.target.value)) })} placeholder="คน" />
              </div>
              <input aria-label="รายละเอียด" className={inputClass} value={x.note} onChange={(e) => set({ note: e.target.value })} placeholder="รายละเอียด / ผล" />
              <PhotoPicker label="" photos={x.photos} onChange={(ph) => set({ photos: ph })} onError={setError} compact />
            </div>
          );
        })}
      </section>

      <FormError message={error} />

      <FormActions>
        <Button type="submit" pending={pending} disabled={!plots.length && !extras.some((x) => x.task_name.trim())}>
          ส่งรายงาน
        </Button>
      </FormActions>
    </form>
  );
}

function PhotoPicker({
  label,
  photos,
  onChange,
  onError,
  compact = false,
}: {
  label: string;
  photos: ReportPhoto[];
  onChange: (photos: ReportPhoto[]) => void;
  onError: (message: string | null) => void;
  compact?: boolean;
}) {
  const [stage, setStage] = useState<PhotoStage>(compact ? "other" : "before");
  const [busy, setBusy] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const latest = useRef(photos);
  latest.current = photos;
  const stages = useMemo(() => Object.entries(PHOTO_STAGE_LABEL) as [PhotoStage, string][], []);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    onError(null);
    const list = [...files].slice(0, 12);
    setBusy((b) => b + list.length);
    for (const f of list) {
      try {
        const url = await uploadEvidence(await compressImage(f), "activities");
        onChange([...latest.current, { url, stage }]);
      } catch (e) {
        onError(e instanceof Error ? e.message : "อัปโหลดรูปไม่สำเร็จ");
      } finally {
        setBusy((b) => b - 1);
      }
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-2">
      {(label || !compact) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">{label}</span>
          <div className="flex gap-1 text-xs">
            {stages.map(([k, v]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStage(k)}
                className={clsx("rounded-full px-2.5 py-1", stage === k ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600")}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={clsx("grid gap-1.5", compact ? "grid-cols-6" : "grid-cols-4 sm:grid-cols-6")}>
        {photos.map((p, i) => (
          <div key={p.url} className="relative aspect-square overflow-hidden rounded-lg bg-slate-100">
            <img src={p.url} alt={`รูป ${i + 1}`} className="size-full object-cover" />
            <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{PHOTO_STAGE_LABEL[p.stage]}</span>
            <button
              type="button"
              aria-label="ลบรูป"
              className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-0.5 text-white"
              onClick={() => onChange(photos.filter((x) => x.url !== p.url))}
            >
              <X className="size-3" aria-hidden />
            </button>
          </div>
        ))}
        {Array.from({ length: busy }, (_, i) => (
          <div key={`b${i}`} className="flex aspect-square items-center justify-center rounded-lg bg-slate-100">
            <LoaderCircle className="size-4 animate-spin text-slate-400" aria-hidden />
          </div>
        ))}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex aspect-square flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:bg-slate-100"
        >
          <Camera className="size-5" aria-hidden />
          <span className="text-[10px]">{compact ? "รูป" : `+ ${PHOTO_STAGE_LABEL[stage]}`}</span>
        </button>
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => add(e.target.files)} />
    </div>
  );
}
