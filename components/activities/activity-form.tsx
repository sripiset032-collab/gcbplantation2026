"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Camera, LoaderCircle, Search, Trash2, X } from "lucide-react";
import { saveActivity, submitCutRequest, type ActivityPlotInput } from "@/app/(app)/activities/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { ACTIVITY_STATUSES, REPAIR_STAGE, STAGES } from "@/lib/constants";
import { cutCostOf, type CutCostMap } from "@/lib/cut-cost";
import { compressImage, formatFileSize } from "@/lib/image-compression";
import { uploadEvidence } from "@/lib/storage";
import type { FormOptions } from "@/lib/activities";
import { isWateringTask, wateringStatus, type WateringRecord } from "@/lib/watering";
import { WorkAreaPicker } from "@/components/activities/work-area-picker";
import type { WorkCircle } from "@/lib/work-areas";
import {
  ActivityExtraFields,
  detailsDraftOf,
  detailsInputOf,
  isFertilizerTask,
  type DetailsDraft,
  type ExpenseOption,
  type PendingEvidence,
} from "@/components/activities/activity-extra-fields";
import type { ActivityExpense, EvidenceStage } from "@/lib/activities";

/** Quick picks for the task name (step 24c) */
const TASK_PRESETS: { label: string; stage: number }[] = [
  { label: "ให้น้ำ", stage: 2 },
  { label: "ใส่ปุ๋ย", stage: 2 },
  { label: "กำจัดวัชพืช", stage: 2 },
  { label: "ฉีดพ่นยา", stage: 2 },
  { label: "ไถผาน 3", stage: 0 },
  { label: "ไถผาน 7", stage: 0 },
  { label: "Rotary", stage: 0 },
  { label: "เจียรตอ หลังเก็บเกี่ยว", stage: 2 },
  { label: "เจียรตอ กำจัดต้นเดิม", stage: 0 },
  { label: "ไถเตรียมดิน", stage: 0 },
  { label: "ปลูก", stage: 1 },
  { label: "ปลูกซ่อม", stage: 1 },
  { label: "ซ่อมเครื่องจักร", stage: REPAIR_STAGE },
  { label: "ซ่อมระบบน้ำ", stage: REPAIR_STAGE },
  { label: "ซ่อมถนน / คันดิน", stage: REPAIR_STAGE },
];

/** Stage index of เก็บเกี่ยว — shows the tons fields */
export const HARVEST_STAGE = 3;

/** One plot in the form; numbers kept as text while typing */
export interface PlotDraft {
  sub_plot_id: string;
  planRai: string;
  actualRai: string;
  /** Used only for plots without an area */
  planPct: string;
  actualPct: string;
  tons: string;
  /** Step 27: circles drawn on the map (undefined = not touched while editing) */
  circles?: WorkCircle[];
  /** area of those circles (ไร่), known once drawn in this form */
  circlesArea?: number;
}

export interface ActivityFormState {
  group_id: string | null;
  legacy_id: string | null;
  plant_id: string;
  stage_index: number;
  task_name: string;
  plan_date: string | null;
  actual_date: string | null;
  status: string;
  photo_url: string | null;
  plots: PlotDraft[];
  /** Step 29b */
  details?: DetailsDraft;
  expense_ids?: string[];
}

const num = (s: string): number | null => {
  const t = s.replace(/,/g, "").trim();
  if (!t) return null;
  const x = Number(t);
  return Number.isFinite(x) ? x : null;
};
const clampPct = (x: number) => Math.max(0, Math.min(100, x));
const r2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number, d = 2) => x.toLocaleString("th-TH", { maximumFractionDigits: d });

export function newPlotDraft(areaRai: number, stageIndex: number): Omit<PlotDraft, "sub_plot_id"> {
  const area = areaRai > 0 ? String(r2(areaRai)) : "";
  return {
    planRai: area,
    // A cut usually covers the whole plot; other work starts at 0
    actualRai: stageIndex === HARVEST_STAGE ? area : "",
    planPct: areaRai > 0 ? "" : "100",
    actualPct: "",
    tons: "",
  };
}

/** % of one plot, from ไร่ when the plot has an area */
function plotPercents(d: PlotDraft, area: number): { plan: number; actual: number } {
  if (area > 0) {
    return {
      plan: clampPct(r2(((num(d.planRai) ?? 0) / area) * 100)),
      actual: clampPct(r2(((num(d.actualRai) ?? 0) / area) * 100)),
    };
  }
  return { plan: clampPct(num(d.planPct) ?? 0), actual: clampPct(num(d.actualPct) ?? 0) };
}

/** ไร่ used for the ตัน/ไร่ ratio: ไร่ที่ทำจริง, else the whole plot */
function cutRai(d: PlotDraft, area: number): number {
  const a = num(d.actualRai);
  return a && a > 0 ? a : area;
}

function suggestStatus(plan: number, actual: number, planDate: string | null, actualDate: string | null): string {
  if (actual >= 100) return "เสร็จสิ้น";
  if (actual < plan) return "ล่าช้า";
  if (planDate && actualDate && actualDate > planDate) return "ล่าช้า";
  return "กำลังดำเนินการ";
}

export function ActivityForm({
  initial,
  options,
  cutCosts,
  watering = [],
  extra,
  onDone,
  onCancel,
}: {
  /** Step 29b: ข้อมูลสำหรับส่วนรายละเอียด/ผูกบิล */
  extra?: {
    expenses: ActivityExpense[];
    /** expense id → group key ที่ผูกอยู่ */
    links: Record<string, string>;
    linksReady: boolean;
    people: string[];
    contractors: string[];
  };
  initial: ActivityFormState;
  options: FormOptions;
  cutCosts: CutCostMap;
  /** Step 24c: watering records of every plot (to show how much of the round is left) */
  watering?: WateringRecord[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ActivityFormState>(initial);
  const [statusTouched, setStatusTouched] = useState(Boolean(initial.group_id || initial.legacy_id));
  const [search, setSearch] = useState("");
  const [photo, setPhoto] = useState<{ file: File; preview: string; originalSize: number } | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  // Step 29b
  const detailsOn = Boolean(options.detailsReady);
  const [details, setDetails] = useState<DetailsDraft>(initial.details ?? detailsDraftOf(null));
  const [expenseIds, setExpenseIds] = useState<string[]>(initial.expense_ids ?? []);
  const [pendingEvidence, setPendingEvidence] = useState<PendingEvidence[]>([]);

  const subPlots = useMemo(
    () => options.subPlots.filter((s) => s.plantId === values.plant_id),
    [options.subPlots, values.plant_id],
  );
  const areaOf = useMemo(() => new Map(options.subPlots.map((s) => [s.id, s.areaRai])), [options.subPlots]);
  const nameOf = useMemo(() => new Map(options.subPlots.map((s) => [s.id, s.name])), [options.subPlots]);
  const selected = useMemo(() => new Set(values.plots.map((p) => p.sub_plot_id)), [values.plots]);
  const isHarvest = values.stage_index === HARVEST_STAGE;
  // Step 69: งานซ่อมไม่ต้องใส่ไร่ (ปลูกซ่อมยังใส่ไร่ตามปกติ) · เสร็จ/ไม่เสร็จดูจากสถานะ
  const noRai = values.stage_index === REPAIR_STAGE && !/ปลูก/.test(values.task_name);
  // Step 54: การตัดบันทึกจากใบส่งมอบเท่านั้น · รายการเก็บเกี่ยวเก่าที่บันทึกเองยังแก้/ลบได้
  const oldManualHarvest = initial.stage_index === HARVEST_STAGE && Boolean(initial.group_id || initial.legacy_id);
  // Step 55: การตัดใหม่บันทึกได้ แต่เป็นคำขอรอ Project manager อนุมัติ/รวมกับใบส่งมอบ
  const isNew = !initial.group_id && !initial.legacy_id;
  const cutRequest = isHarvest && isNew;
  const isWatering = isWateringTask(values.task_name);
  // รอบให้น้ำปัจจุบันของแต่ละแปลง ไม่นับรายการที่กำลังแก้
  const water = useMemo(
    () => (isWatering ? wateringStatus(watering, areaOf, initial.group_id ?? initial.legacy_id) : null),
    [isWatering, watering, areaOf, initial.group_id, initial.legacy_id],
  );

  // Totals across every plot (area-weighted %)
  const totals = useMemo(() => {
    let area = 0;
    let weight = 0;
    let planW = 0;
    let actualW = 0;
    let doneRai = 0;
    let tons = 0;
    let tonRai = 0;
    for (const d of values.plots) {
      const a = areaOf.get(d.sub_plot_id) ?? 0;
      const w = a > 0 ? a : 1;
      const pct = plotPercents(d, a);
      area += a;
      weight += w;
      planW += pct.plan * w;
      actualW += pct.actual * w;
      doneRai += a > 0 ? (num(d.actualRai) ?? 0) : 0;
      const t = isHarvest ? num(d.tons) : null;
      if (t && t > 0) {
        tons += t;
        tonRai += cutRai(d, a);
      }
    }
    return {
      area,
      doneRai,
      plan: weight ? r2(planW / weight) : 0,
      actual: weight ? r2(actualW / weight) : 0,
      tons,
      tonsPerRai: tonRai > 0 ? tons / tonRai : null,
    };
  }, [values.plots, areaOf, isHarvest]);

  // Keep the suggested status in step with the numbers until the user picks one
  const suggested = noRai ? (values.actual_date ? "เสร็จสิ้น" : "กำลังดำเนินการ") : suggestStatus(totals.plan, totals.actual, values.plan_date, values.actual_date);
  const status = statusTouched ? values.status : suggested;

  // ค่าตัด บาท/ตัน ของวันที่ตัดจริง: น้ำมันรถตัดวันนั้น ÷ ตันทุกแปลงวันนั้น (รวมกิจกรรมนี้)
  const cutCost = useMemo(() => {
    if (!isHarvest || !values.actual_date) return null;
    const day = cutCosts[values.actual_date];
    const initialTons =
      initial.actual_date === values.actual_date ? initial.plots.reduce((s, p) => s + (num(p.tons) ?? 0), 0) : 0;
    // ตันที่ส่งลูกค้าวันนั้นมาก่อน · ถ้าไม่มีการส่ง ใช้ตันเก็บเกี่ยวของวันนั้น (รวมกิจกรรมนี้)
    const fromDelivery = day?.tonSource === "delivery";
    const dayTons = fromDelivery ? day.tons : Math.max(0, (day?.tons ?? 0) - initialTons) + totals.tons;
    return { fuel: day?.fuel ?? 0, tons: dayTons, fromDelivery, perTon: cutCostOf(day?.fuel ?? 0, dayTons) };
  }, [isHarvest, values.actual_date, cutCosts, initial, totals.tons]);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  const myKey = initial.group_id ?? initial.legacy_id;
  const expenseOptions = useMemo<ExpenseOption[]>(() => {
    if (!extra || !values.plant_id) return [];
    const center = values.actual_date ?? values.plan_date ?? new Date().toISOString().slice(0, 10);
    const t = Date.parse(`${center}T00:00:00Z`);
    return extra.expenses
      .filter((x) => x.plantId === values.plant_id && !x.deliveryId)
      .filter((x) => expenseIds.includes(x.id) || Math.abs(Date.parse(`${x.date}T00:00:00Z`) - t) <= 30 * 86_400_000)
      .map((x) => ({
        id: x.id,
        date: x.date,
        category: x.category,
        amount: x.amount,
        subPlotName: x.subPlotId ? (nameOf.get(x.subPlotId) ?? null) : "ส่วนกลาง",
        takenByOther: Boolean(extra.links[x.id] && extra.links[x.id] !== myKey),
      }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [extra, values.plant_id, values.actual_date, values.plan_date, expenseIds, nameOf, myKey]);

  async function addEvidence(stage: EvidenceStage, files: FileList | null) {
    if (!files?.length) return;
    setCompressing(true);
    try {
      const add: PendingEvidence[] = [];
      for (const f of Array.from(files).slice(0, 10)) {
        const isImg = f.type.startsWith("image/");
        const file = isImg ? await compressImage(f) : f;
        add.push({ key: crypto.randomUUID(), stage, file, preview: isImg ? URL.createObjectURL(file) : null });
      }
      setPendingEvidence((prev) => [...prev, ...add]);
    } finally {
      setCompressing(false);
    }
  }

  function update(patch: Partial<ActivityFormState>) {
    setValues((prev) => ({ ...prev, ...patch }));
  }

  function togglePlot(id: string) {
    setValues((prev) =>
      prev.plots.some((p) => p.sub_plot_id === id)
        ? { ...prev, plots: prev.plots.filter((p) => p.sub_plot_id !== id) }
        : { ...prev, plots: [...prev.plots, { sub_plot_id: id, ...newPlotDraft(areaOf.get(id) ?? 0, prev.stage_index) }] },
    );
  }

  function updatePlot(id: string, patch: Partial<PlotDraft>) {
    setValues((prev) => ({ ...prev, plots: prev.plots.map((p) => (p.sub_plot_id === id ? { ...p, ...patch } : p)) }));
  }

  async function onPhotoSelected(file: File | undefined) {
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const compressed = await compressImage(file);
      setPhoto({ file: compressed, preview: URL.createObjectURL(compressed), originalSize: file.size });
    } finally {
      setCompressing(false);
    }
  }

  function toInput(d: PlotDraft): ActivityPlotInput | string {
    const area = areaOf.get(d.sub_plot_id) ?? 0;
    const name = nameOf.get(d.sub_plot_id) ?? "";
    if (noRai)
      return {
        sub_plot_id: d.sub_plot_id,
        plan_rai: 0,
        actual_rai: 0,
        plan_percent: 100,
        actual_percent: status === "เสร็จสิ้น" ? 100 : 0,
        tons: null,
        ...(d.circles !== undefined ? { work_areas: d.circles } : {}),
      };
    const planRai = area > 0 ? num(d.planRai) : null;
    const actualRai = area > 0 ? num(d.actualRai) : null;
    // Step 24c: ต้องใส่จำนวนไร่ทุกแปลง เพื่อเทียบแผน
    if (area > 0 && planRai === null) return `${name}: กรุณาใส่ "ไร่ตามแผน" (พื้นที่ทั้งแปลง ${fmt(area)} ไร่)`;
    if (area > 0 && actualRai === null) return `${name}: กรุณาใส่ "${isHarvest ? "ไร่ที่ตัด" : "ไร่ที่ทำจริง"}" (ยังไม่ได้ทำใส่ 0)`;
    if (area === 0 && (num(d.planPct) === null || num(d.actualPct) === null)) return `${name}: กรุณาใส่ % แผนและ % ที่ทำจริง (แปลงนี้ยังไม่มีพื้นที่)`;
    const tons = isHarvest ? num(d.tons) : null;
    if (area > 0 && actualRai !== null && actualRai > area * 1.05) {
      return `${name}: ไร่ที่ทำจริง (${fmt(actualRai)}) มากกว่าพื้นที่แปลง (${fmt(area)} ไร่)`;
    }
    const pct = plotPercents(d, area);
    return {
      sub_plot_id: d.sub_plot_id,
      plan_rai: planRai,
      actual_rai: actualRai,
      plan_percent: pct.plan,
      actual_percent: pct.actual,
      tons,
      ...(d.circles !== undefined ? { work_areas: d.circles } : {}),
    };
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (isHarvest && !oldManualHarvest && !isNew) {
      setError("เปลี่ยนกิจกรรมเดิมเป็นการตัดไม่ได้ กรุณาบันทึกการตัดเป็นรายการใหม่");
      return;
    }
    if (!values.plots.length) {
      setError("กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง");
      return;
    }
    const plots: ActivityPlotInput[] = [];
    for (const d of values.plots) {
      const r = toInput(d);
      if (typeof r === "string") {
        setError(r);
        return;
      }
      plots.push(r);
    }
    startTransition(async () => {
      let photoUrl = values.photo_url;
      if (photo) {
        setPhase("uploading");
        try {
          photoUrl = await uploadEvidence(photo.file, "activities");
        } catch (err) {
          setPhase("idle");
          setError(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
          return;
        }
      }
      let evidence = details.evidence;
      if (detailsOn && pendingEvidence.length) {
        setPhase("uploading");
        try {
          const uploaded: { stage: EvidenceStage; url: string }[] = [];
          for (const p of pendingEvidence) uploaded.push({ stage: p.stage, url: await uploadEvidence(p.file, "activities") });
          evidence = [...evidence, ...uploaded];
          // อัปแล้วไม่ต้องอัปซ้ำถ้ากดบันทึกอีกครั้ง
          setDetails((d) => ({ ...d, evidence }));
          setPendingEvidence([]);
        } catch (err) {
          setPhase("idle");
          setError(err instanceof Error ? err.message : "อัปโหลดหลักฐานไม่สำเร็จ");
          return;
        }
      }
      setPhase("saving");
      const save = cutRequest ? submitCutRequest : saveActivity;
      const result = await save({
        group_id: values.group_id,
        legacy_id: values.legacy_id,
        plant_id: values.plant_id,
        stage_index: values.stage_index,
        task_name: values.task_name,
        plan_date: values.plan_date,
        actual_date: values.actual_date,
        status,
        photo_url: photoUrl,
        plots,
        ...(detailsOn
          ? {
              details: detailsInputOf(details, { watering: isWatering, fertilizer: isFertilizerTask(values.task_name) }, evidence),
              ...(extra?.linksReady ? { expense_ids: expenseIds } : {}),
            }
          : {}),
      });
      setPhase("idle");
      if (result.ok) onDone();
      else {
        // The activity itself was saved (only the map part failed): further saves edit it.
        if (result.groupId) update({ group_id: result.groupId, legacy_id: null });
        setError(result.error);
      }
    });
  }

  const shownPhoto = photo?.preview ?? values.photo_url;
  const q = search.trim().toLowerCase();
  const pickable = subPlots.filter((s) => !q || s.name.toLowerCase().includes(q));

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plant" htmlFor="act-plant" required>
          <select
            id="act-plant"
            required
            value={values.plant_id}
            onChange={(e) => update({ plant_id: e.target.value, plots: [] })}
            className={inputClass}
          >
            <option value="" disabled>
              เลือก Plant
            </option>
            {options.plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ขั้นตอน" htmlFor="act-stage" required>
          <select
            id="act-stage"
            value={values.stage_index}
            onChange={(e) => update({ stage_index: Number(e.target.value) })}
            className={inputClass}
          >
            {STAGES.map((name, i) => (
              <option key={name} value={i} disabled={i === HARVEST_STAGE && !oldManualHarvest && !isNew}>
                {i + 1}. {name}
                {i === HARVEST_STAGE && isNew ? " (รอ PM อนุมัติ)" : ""}
              </option>
            ))}
          </select>
          {oldManualHarvest ? (
            <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">
              รายการเก็บเกี่ยวนี้บันทึกเองก่อนมีขั้นตอนอนุมัติ ถ้าซ้ำกับใบส่งมอบ ให้ PM กดรวมที่หน้า รออนุมัติการตัด · ดูใบส่งมอบที่{" "}
              <a href="/deliveries" className="font-medium underline">
                ส่งมอบลูกค้า
              </a>
            </p>
          ) : cutRequest ? (
            <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">
              การตัดที่บันทึกที่นี่จะเป็น <strong>รออนุมัติ</strong> ยังไม่นับในพื้นที่ตัดและรายงาน จนกว่า Project manager
              จะรวมกับใบส่งมอบหรืออนุมัติ · ถ้าส่งของลูกค้าแล้ว ระบบลงการตัดจาก{" "}
              <a href="/deliveries" className="font-medium underline">
                ใบส่งมอบ
              </a>{" "}
              ให้อัตโนมัติ
            </p>
          ) : null}
        </Field>
        <Field label="ชื่อกิจกรรม" htmlFor="act-task" required className="sm:col-span-2">
          <input
            id="act-task"
            required
            value={values.task_name}
            onChange={(e) => update({ task_name: e.target.value })}
            className={inputClass}
            placeholder={isHarvest ? "เช่น ตัดหญ้ารอบ 2" : "เช่น ไถผาน 3, ใส่ปุ๋ยรอบ 1"}
          />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {TASK_PRESETS.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => update({ task_name: t.label, stage_index: t.stage })}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${values.task_name === t.label ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="วันที่ตามแผน" htmlFor="act-plan-date">
          <input
            id="act-plan-date"
            type="date"
            value={values.plan_date ?? ""}
            onChange={(e) => update({ plan_date: e.target.value || null })}
            className={inputClass}
          />
        </Field>
        <Field label={isHarvest ? "วันที่ตัดจริง" : "วันที่ทำจริง"} htmlFor="act-actual-date">
          <input
            id="act-actual-date"
            type="date"
            value={values.actual_date ?? ""}
            onChange={(e) => update({ actual_date: e.target.value || null })}
            className={inputClass}
          />
        </Field>
      </div>

      {/* แปลงย่อย (เลือกได้หลายแปลง) */}
      <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4" disabled={!values.plant_id}>
        <legend className="px-1 text-sm font-medium text-slate-700">
          แปลงย่อย <span className="text-rose-600">*</span>{" "}
          <span className="font-normal text-slate-500">เลือกได้หลายแปลง ({values.plots.length} แปลง)</span>
        </legend>

        {!values.plant_id ? (
          <p className="text-sm text-slate-500">เลือก Plant ก่อน</p>
        ) : subPlots.length === 0 ? (
          <p className="text-sm text-slate-500">Plant นี้ยังไม่มีแปลงย่อย</p>
        ) : (
          <div className="space-y-2">
            {subPlots.length > 8 && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input
                  type="search"
                  aria-label="ค้นหาแปลงย่อย"
                  placeholder="ค้นหาชื่อแปลง / เจ้าของ"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`${inputClass} pl-9`}
                />
              </div>
            )}
            <ul className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto rounded-lg bg-slate-50 p-1.5 sm:grid-cols-2">
              {pickable.map((s) => {
                const on = selected.has(s.id);
                return (
                  <li key={s.id}>
                    <label
                      className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${on ? "bg-emerald-100 text-emerald-900" : "text-slate-700 hover:bg-white"}`}
                    >
                      <input type="checkbox" checked={on} onChange={() => togglePlot(s.id)} className="size-4 accent-emerald-700" />
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      {s.areaRai > 0 && <span className="shrink-0 text-xs text-slate-500 tabular-nums">{fmt(s.areaRai)} ไร่</span>}
                    </label>
                  </li>
                );
              })}
              {pickable.length === 0 && <li className="px-2 py-1.5 text-sm text-slate-500">ไม่พบแปลงที่ค้นหา</li>}
            </ul>
          </div>
        )}

        {values.plots.length > 0 && (
          <ul className="space-y-2">
            {values.plots.map((d) => {
              const area = areaOf.get(d.sub_plot_id) ?? 0;
              const pct = plotPercents(d, area);
              const t = num(d.tons);
              const tpr = isHarvest && t && t > 0 && cutRai(d, area) > 0 ? t / cutRai(d, area) : null;
              const id = d.sub_plot_id;
              return (
                <li key={id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <p className="min-w-0 text-sm font-medium text-slate-900">
                      {nameOf.get(id)}
                      <span className="ml-1 font-normal text-slate-500">{area > 0 ? `· พื้นที่ ${fmt(area)} ไร่` : "· ยังไม่ได้ใส่พื้นที่แปลง"}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => togglePlot(id)}
                      className="grid size-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`เอา ${nameOf.get(id)} ออก`}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  {!noRai && <div className={`grid gap-2 ${isHarvest ? "grid-cols-3" : "grid-cols-2"}`}>
                    {area > 0 ? (
                      <>
                        <SmallNum id={`pr-${id}`} label="ไร่ตามแผน *" value={d.planRai} onChange={(v) => updatePlot(id, { planRai: v })} />
                        <SmallNum id={`ar-${id}`} label={isHarvest ? "ไร่ที่ตัด *" : "ไร่ที่ทำจริง *"} value={d.actualRai} onChange={(v) => updatePlot(id, { actualRai: v })} />
                      </>
                    ) : (
                      <>
                        <SmallNum id={`pp-${id}`} label="แผน (%)" value={d.planPct} onChange={(v) => updatePlot(id, { planPct: v })} />
                        <SmallNum id={`ap-${id}`} label="จริง (%)" value={d.actualPct} onChange={(v) => updatePlot(id, { actualPct: v })} />
                      </>
                    )}
                    {isHarvest && <SmallNum id={`t-${id}`} label="ตัน" value={d.tons} onChange={(v) => updatePlot(id, { tons: v })} />}
                  </div>}
                  {(area > 0 || options.workAreasReady) && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                      {options.workAreasReady && (
                        <WorkAreaPicker
                          subPlotId={id}
                          plotName={nameOf.get(id) ?? ""}
                          groupId={values.group_id}
                          circles={d.circles ?? []}
                          areaRai={d.circlesArea ?? null}
                          defaultShape={isHarvest || /ตัด/.test(values.task_name) ? "rect" : undefined}
                          onChange={(circles, drawn, useAsRai) =>
                            updatePlot(id, {
                              circles,
                              circlesArea: drawn,
                              ...(useAsRai && area > 0 && circles.length
                                ? { actualRai: String(r2(Math.min(area, drawn))) }
                                : {}),
                            })
                          }
                        />
                      )}
                      {area > 0 && !noRai && (
                      <button type="button" onClick={() => updatePlot(id, { planRai: String(r2(area)), actualRai: String(r2(area)) })} className="rounded-md border border-slate-300 px-2 py-0.5 text-slate-600 hover:bg-slate-50">
                        ทำครบทั้งแปลง ({fmt(area)} ไร่)
                      </button>
                      )}
                      {water && (() => {
                        const w = water.get(id);
                        const done = w?.currentRai ?? 0;
                        const left = Math.max(0, r2(area - done));
                        return (
                          <>
                            <span className="rounded-md bg-sky-50 px-2 py-0.5 text-sky-800">
                              รอบให้น้ำนี้ให้ไปแล้ว {fmt(done)}/{fmt(area)} ไร่ · เหลือ {fmt(left)} ไร่
                            </span>
                            {left > 0 && left < area && (
                              <button type="button" onClick={() => updatePlot(id, { actualRai: String(left) })} className="rounded-md border border-sky-300 px-2 py-0.5 text-sky-800 hover:bg-sky-50">
                                ใส่ไร่ที่เหลือ
                              </button>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                  <p className={noRai ? "hidden" : "mt-1.5 text-xs text-slate-500 tabular-nums"}>
                    แผน {fmt(pct.plan, 1)}% · จริง {fmt(pct.actual, 1)}%
                    {tpr !== null && <span className="font-medium text-emerald-800"> · {fmt(tpr)} ตัน/ไร่</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {values.plots.length > 0 && noRai && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">งานซ่อมไม่ต้องใส่จำนวนไร่ เลือกแค่แปลงที่ซ่อม · ค่าใช้จ่ายให้บันทึกที่หน้าค่าใช้จ่าย เลือก “ลงทุน: งานซ่อม”</p>
        )}
        {values.plots.length > 0 && !noRai && (
          <dl className="grid grid-cols-2 gap-2 rounded-lg bg-emerald-50 p-3 text-xs sm:grid-cols-4">
            <Stat label="ความคืบหน้า (คิดตามไร่)" value={`${fmt(totals.actual, 1)}% / แผน ${fmt(totals.plan, 1)}%`} />
            <Stat label="ไร่ที่ทำแล้ว" value={totals.area > 0 ? `${fmt(totals.doneRai)} / ${fmt(totals.area)} ไร่` : "–"} />
            {isHarvest && <Stat label="ตันรวม" value={totals.tons > 0 ? `${fmt(totals.tons, 3)} ตัน` : "–"} />}
            {isHarvest && <Stat label="ตัน/ไร่ (ครั้งนี้)" value={totals.tonsPerRai !== null ? fmt(totals.tonsPerRai) : "–"} />}
          </dl>
        )}

        {cutCost && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            ค่าตัดวันนี้:{" "}
            {cutCost.perTon !== null ? (
              <>
                <strong className="text-sm">฿{fmt(cutCost.perTon)}/ตัน</strong> (น้ำมันรถตัด ฿{fmt(cutCost.fuel)} ÷ {fmt(cutCost.tons, 3)} ตัน{" "}
                {cutCost.fromDelivery ? "ที่ส่งลูกค้าทั้งวัน" : "เก็บเกี่ยวทุกแปลงในวันนั้น"})
              </>
            ) : cutCost.fuel > 0 ? (
              <>น้ำมันรถตัด ฿{fmt(cutCost.fuel)} · ใส่ตันเพื่อคำนวณ บาท/ตัน</>
            ) : (
              <>ยังไม่มีค่าน้ำมันรถตัดของวันที่นี้ (บันทึกที่หน้าค่าใช้จ่าย หมวดค่าน้ำมัน → รถตัด)</>
            )}
          </p>
        )}
      </fieldset>

      <Field label="สถานะ" htmlFor="act-status" required hint={statusTouched ? undefined : "ระบบเลือกให้อัตโนมัติจาก % และวันที่ เปลี่ยนเองได้"}>
        <select
          id="act-status"
          value={status}
          onChange={(e) => {
            setStatusTouched(true);
            update({ status: e.target.value });
          }}
          className={inputClass}
        >
          {ACTIVITY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>

      {detailsOn && (
        <ActivityExtraFields
          value={details}
          onChange={(patch) => setDetails((d) => ({ ...d, ...patch }))}
          pending={pendingEvidence}
          onAddEvidence={addEvidence}
          onRemovePending={(key) => setPendingEvidence((prev) => prev.filter((p) => p.key !== key))}
          compressing={compressing}
          taskName={values.task_name}
          isHarvest={isHarvest}
          doneRai={totals.doneRai}
          machines={options.machines ?? []}
          people={extra?.people ?? []}
          contractors={extra?.contractors ?? []}
          expenseOptions={expenseOptions}
          expenseIds={expenseIds}
          onExpenseIds={setExpenseIds}
          linksReady={Boolean(extra?.linksReady)}
        />
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">รูปถ่ายหน้างาน (รูปหลัก)</p>
        {shownPhoto ? (
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shownPhoto} alt="ตัวอย่างรูปหน้างาน" className="size-24 rounded-lg border border-slate-200 object-cover" />
            <div className="space-y-2 text-xs text-slate-500">
              {photo && (
                <p>
                  ลดขนาดจาก {formatFileSize(photo.originalSize)} เหลือ {formatFileSize(photo.file.size)}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <Camera className="size-4" aria-hidden /> เปลี่ยนรูป
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => onPhotoSelected(e.target.files?.[0])} />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPhoto(null);
                    update({ photo_url: null });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="size-4" aria-hidden /> เอารูปออก
                </button>
              </div>
            </div>
          </div>
        ) : (
          <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600 hover:border-emerald-400 hover:bg-emerald-50/40">
            {compressing ? (
              <LoaderCircle className="size-6 animate-spin text-emerald-700" aria-hidden />
            ) : (
              <Camera className="size-6 text-emerald-700" aria-hidden />
            )}
            <span className="font-medium">{compressing ? "กำลังย่อขนาดรูป…" : "ถ่ายรูปหรือเลือกรูป"}</span>
            <span className="text-xs text-slate-400">ระบบย่อขนาดอัตโนมัติก่อนอัปโหลด เหมาะกับเน็ตมือถือ</span>
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => onPhotoSelected(e.target.files?.[0])} />
          </label>
        )}
      </div>

      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending} disabled={compressing || values.plots.length === 0}>
          {phase === "uploading" ? "กำลังอัปโหลดรูป…" : phase === "saving" ? "กำลังบันทึก…" : cutRequest ? "ส่งให้ PM อนุมัติ" : "บันทึกกิจกรรม"}
        </Button>
      </FormActions>
    </form>
  );
}

function SmallNum({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs text-slate-600">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
        className={`${inputClass} py-2 tabular-nums`}
        placeholder="0"
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-emerald-800/80">{label}</dt>
      <dd className="font-semibold text-emerald-950 tabular-nums">{value}</dd>
    </div>
  );
}
