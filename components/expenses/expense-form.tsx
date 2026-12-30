"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Camera, Fuel, FileText, LoaderCircle, Trash2 } from "lucide-react";
import { saveExpense, type ExpenseInput } from "@/app/(app)/expenses/actions";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { STAGES } from "@/lib/constants";
import { COST_KINDS, costKindOf, stageForKind } from "@/lib/cost-kind";
import { compressImage, formatFileSize } from "@/lib/image-compression";
import { uploadEvidence } from "@/lib/storage";
import type { ExpenseFormOptions } from "@/lib/expenses";
import { formatThaiShortDate } from "@/lib/format";
import { computeShares, mainPlotOf, type SplitMode } from "@/lib/expense-split";
import { defaultPurpose, FUEL_TYPES, isFuelCategory, isStockType, isTractor, purposeOf, round2, vehicleTypeOf } from "@/lib/fuel";

export const OVERHEAD = "__overhead";

interface Receipt {
  file: File;
  preview: string | null;
  originalSize: number;
}

export function ExpenseForm({
  initial,
  options,
  onDone,
  onCancel,
}: {
  initial: ExpenseInput;
  options: ExpenseFormOptions;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ExpenseInput>(initial);
  const [subPlotChoice, setSubPlotChoice] = useState(initial.id ? (initial.sub_plot_id ?? OVERHEAD) : (initial.sub_plot_id ?? ""));
  const [amountText, setAmountText] = useState(initial.amount ? String(initial.amount) : "");
  const [fuelPriceText, setFuelPriceText] = useState(initial.fuel_price_per_liter ? String(initial.fuel_price_per_liter) : "");
  const [allocText, setAllocText] = useState<Record<string, string>>(() =>
    Object.fromEntries((initial.fuel_allocation ?? []).map((a) => [a.machine, String(a.amount)])),
  );
  const [noteText, setNoteText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (initial.fuel_allocation ?? [])
        .filter((a) => a.note && a.note !== a.purpose && !(!a.purpose && /^(ทอยหญ้าขึ้นรถ(สิบล้อ)?|ขนส่งไปหาลูกค้า)$/.test(a.note)))
        .map((a) => [a.machine, a.note ?? ""]),
    ),
  );
  // Step 30: ใช้น้ำมันทำกิจกรรมอะไร (old rows: guessed from the note)
  const [purposeText, setPurposeText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (initial.fuel_allocation ?? []).map((a) => [a.machine, purposeOf(a, vehicleTypeOf(options.machineTypes ?? {}, a.machine))]),
    ),
  );
  const isStock = (m: string) => isStockType(vehicleTypeOf(options.machineTypes ?? {}, m));
  const purposeFor = (m: string) => (isStock(m) ? "" : purposeText[m] || defaultPurpose(vehicleTypeOf(options.machineTypes ?? {}, m)) || "");
  // Step 24: แบ่งบิลให้หลายแปลง ตาม % หรือ ตันโดยประมาณ
  const [splitMode, setSplitMode] = useState<SplitMode>(initial.plot_split?.mode ?? "percent");
  const [splitRows, setSplitRows] = useState<{ sub_plot_id: string; value: string }[]>(
    initial.plot_split && initial.plot_split.plots.length > 1
      ? initial.plot_split.plots.map((p) => ({ sub_plot_id: p.sub_plot_id, value: String(p.value) }))
      : [],
  );
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const subPlots = useMemo(
    () => options.subPlots.filter((s) => s.plantId === values.plant_id),
    [options.subPlots, values.plant_id],
  );

  const isFuel = isFuelCategory(values.category);
  // Active machines, plus any machine already used in this record that has since been hidden
  const machines = useMemo(() => {
    const extra = (initial.fuel_allocation ?? []).map((a) => a.machine).filter((m) => !options.fuelMachines.includes(m));
    return [...options.fuelMachines, ...extra];
  }, [options.fuelMachines, initial.fuel_allocation]);
  const totalAmount = parseMoney(amountText);
  const fuelPrice = parseMoney(fuelPriceText);
  const allocated = round2(machines.reduce((s, m) => s + parseMoney(allocText[m] ?? ""), 0));
  const remaining = round2(totalAmount - allocated);

  // ค่าตัด บาท/ตัน (ขั้นที่ 20): น้ำมันรถตัดทั้งวัน (รวมรายการนี้) ÷ ตันที่ส่งลูกค้าทั้งวัน (ไม่มีการส่ง = ตันเก็บเกี่ยว)
  const cutterHere = round2(options.cutters.reduce((s, m) => s + parseMoney(allocText[m] ?? ""), 0));
  const cutterBefore =
    initial.id && initial.expense_date === values.expense_date
      ? (initial.fuel_allocation ?? []).filter((a) => options.cutters.includes(a.machine)).reduce((s, a) => s + a.amount, 0)
      : 0;
  const cutDay = options.cutCosts[values.expense_date];
  const cutFuelDay = round2(Math.max(0, (cutDay?.fuel ?? 0) - cutterBefore) + cutterHere);
  const cutTonsDay = cutDay?.tons ?? 0;
  const overAllocated = remaining < 0;
  const splitting = splitRows.length > 1;
  const splitTotal = splitRows.reduce((a, r) => a + (parseMoney(r.value) || 0), 0);
  function startSplit() {
    const first = subPlotChoice && subPlotChoice !== OVERHEAD ? subPlotChoice : "";
    setSplitRows([
      { sub_plot_id: first, value: splitMode === "percent" ? "50" : "" },
      { sub_plot_id: "", value: splitMode === "percent" ? "50" : "" },
    ]);
  }
  function updateSplitRow(i: number, patch: Partial<{ sub_plot_id: string; value: string }>) {
    setSplitRows((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }
  function removeSplitRow(i: number) {
    setSplitRows((rows) => {
      const next = rows.filter((_, j) => j !== i);
      if (next.length > 1) return next;
      if (next[0]?.sub_plot_id) setSubPlotChoice(next[0].sub_plot_id);
      return [];
    });
  }

  useEffect(
    () => () => {
      if (receipt?.preview) URL.revokeObjectURL(receipt.preview);
    },
    [receipt],
  );

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.type === "application/pdf") {
      setReceipt({ file, preview: null, originalSize: file.size });
      return;
    }
    setCompressing(true);
    try {
      const compressed = await compressImage(file);
      setReceipt({ file: compressed, preview: URL.createObjectURL(compressed), originalSize: file.size });
    } finally {
      setCompressing(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    let plotSplit: ExpenseInput["plot_split"] = null;
    let mainPlot: string | null = subPlotChoice === OVERHEAD ? null : subPlotChoice;
    if (splitting) {
      const rows = splitRows.map((r) => ({ sub_plot_id: r.sub_plot_id, value: parseMoney(r.value) }));
      const r = computeShares(splitMode, rows);
      if (typeof r === "string") return setError(r);
      plotSplit = { mode: splitMode, plots: rows };
      mainPlot = mainPlotOf(r);
    } else if (!subPlotChoice) {
      setError("กรุณาเลือกแปลงย่อย หรือ “ส่วนกลาง Plant”");
      return;
    }
    const amount = Number(amountText.replace(/,/g, ""));
    if (isFuel) {
      if (!values.fuel_type) {
        setError("กรุณาเลือกชนิดน้ำมัน");
        return;
      }
      if (!(fuelPrice > 0)) {
        setError("กรุณากรอกราคาน้ำมันต่อลิตร");
        return;
      }
      if (overAllocated) {
        setError(`ยอดที่แบ่งให้เครื่องจักรเกินยอดค่าน้ำมันอยู่ ${formatMoney(-remaining)} บาท กรุณาแก้ให้ไม่เกินยอดรวม`);
        return;
      }
    }
    if (isFuel) {
      const missing = machines.find((m) => parseMoney(allocText[m] ?? "") > 0 && !isStock(m) && !purposeFor(m));
      if (missing) {
        setError(`กรุณาเลือกว่าใช้น้ำมัน ${missing} ทำอะไร`);
        return;
      }
    }
    const fuelAllocation = machines
      .map((m) => {
        const note = (noteText[m] ?? "").trim();
        const purpose = purposeFor(m);
        return { machine: m, amount: round2(parseMoney(allocText[m] ?? "")), ...(note ? { note } : {}), ...(purpose ? { purpose } : {}) };
      })
      .filter((a) => a.amount > 0);
    startTransition(async () => {
      let receiptUrl = values.receipt_url;
      if (receipt) {
        setPhase("uploading");
        try {
          receiptUrl = await uploadEvidence(receipt.file, "receipts");
        } catch (err) {
          setPhase("idle");
          setError(err instanceof Error ? err.message : "อัปโหลดใบเสร็จไม่สำเร็จ");
          return;
        }
      }
      setPhase("saving");
      const result = await saveExpense({
        ...values,
        sub_plot_id: mainPlot,
        plot_split: plotSplit,
        amount,
        receipt_url: receiptUrl,
        fuel_type: isFuel ? values.fuel_type : null,
        fuel_price_per_liter: isFuel ? fuelPrice : null,
        fuel_allocation: isFuel ? fuelAllocation : null,
      });
      setPhase("idle");
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  const existingIsPdf = !receipt && values.receipt_url?.toLowerCase().endsWith(".pdf");
  const preview = receipt ? receipt.preview : existingIsPdf ? null : values.receipt_url;
  const hasReceipt = Boolean(receipt || values.receipt_url);

  const costKind = costKindOf(values.stage_name);

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Step 69: แยกเงินลงทุน (เพาะปลูก / งานซ่อม) ออกจากค่าดำเนินงาน */}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700">ประเภทต้นทุน</legend>
        <div role="radiogroup" aria-label="ประเภทต้นทุน" className="grid grid-cols-3 gap-2">
          {COST_KINDS.map((k) => {
            const on = costKind === k.key;
            return (
              <button
                key={k.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setValues((v) => ({ ...v, stage_name: stageForKind(k.key, v.stage_name) }))}
                className={`rounded-xl px-2 py-2 text-left ${on ? "border-2 border-emerald-600 bg-emerald-50" : "border border-slate-300 bg-white hover:bg-slate-50"}`}
              >
                <span className="block text-sm font-semibold text-slate-900">{k.label}</span>
                <span className="hidden text-xs text-slate-500 sm:block">{k.hint}</span>
              </button>
            );
          })}
        </div>
        {costKind !== "operating" && !splitting && subPlotChoice === OVERHEAD && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            เงินลงทุนนี้ลงไว้ที่ส่วนกลาง Plant จึงยังไม่เข้าต้นทุนของแปลงใด ถ้ารู้แปลง ให้เลือกแปลง หรือกด “แบ่งค่าใช้จ่ายนี้ให้หลายแปลง”
          </p>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="วันที่" htmlFor="exp-date" required>
          <input
            id="exp-date"
            type="date"
            required
            value={values.expense_date}
            onChange={(e) => setValues((v) => ({ ...v, expense_date: e.target.value }))}
            className={inputClass}
          />
        </Field>
        <Field label="จำนวนเงิน (บาท)" htmlFor="exp-amount" required>
          <input
            id="exp-amount"
            required
            inputMode="decimal"
            pattern="[0-9,]*\.?[0-9]{0,2}"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            className={`${inputClass} text-right text-base font-semibold tabular-nums`}
            placeholder="0.00"
          />
        </Field>
        <Field label="Plant" htmlFor="exp-plant" required>
          <select
            id="exp-plant"
            required
            value={values.plant_id}
            onChange={(e) => {
              setValues((v) => ({ ...v, plant_id: e.target.value }));
              setSubPlotChoice("");
              setSplitRows([]);
            }}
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
        {splitting ? (
          <fieldset className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-medium text-slate-700">
              แบ่งค่าใช้จ่ายให้หลายแปลง<span className="ml-0.5 text-rose-600">*</span>
            </legend>
            <div role="radiogroup" aria-label="วิธีแบ่ง" className="grid grid-cols-2 gap-2">
              {(
                [
                  ["percent", "ตาม % (รวม 100%)"],
                  ["tons", "ตามน้ำหนักตัน (ประมาณ)"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={splitMode === m}
                  onClick={() => setSplitMode(m)}
                  className={
                    splitMode === m
                      ? "rounded-lg border-2 border-emerald-600 bg-white px-2 py-1.5 text-sm font-semibold text-emerald-800"
                      : "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {splitRows.map((r, i) => {
              const v = parseMoney(r.value) || 0;
              const share = splitTotal > 0 ? v / splitTotal : 0;
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`แปลงที่ ${i + 1}`}
                    value={r.sub_plot_id}
                    onChange={(e) => updateSplitRow(i, { sub_plot_id: e.target.value })}
                    className={`${inputClass} min-w-0 flex-1`}
                  >
                    <option value="" disabled>
                      เลือกแปลง
                    </option>
                    {subPlots.map((s) => (
                      <option key={s.id} value={s.id} disabled={s.id !== r.sub_plot_id && splitRows.some((x) => x.sub_plot_id === s.id)}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <span className="flex items-center gap-1">
                    <input
                      aria-label={splitMode === "percent" ? `% ของแปลงที่ ${i + 1}` : `ตันโดยประมาณของแปลงที่ ${i + 1}`}
                      inputMode="decimal"
                      value={r.value}
                      onChange={(e) => updateSplitRow(i, { value: e.target.value })}
                      className={`${inputClass} w-20 text-right tabular-nums sm:w-24`}
                      placeholder={splitMode === "percent" ? "%" : "ตัน"}
                    />
                    <span className="w-8 text-xs text-slate-500">{splitMode === "percent" ? "%" : "ตัน"}</span>
                  </span>
                  <span className="w-24 text-right text-xs text-slate-600 tabular-nums">
                    {totalAmount > 0 && share > 0 ? `฿${formatMoney(Math.round(totalAmount * share * 100) / 100)}` : ""}
                    {splitMode === "tons" && share > 0 && <span className="block text-slate-400">{formatDecimal(share * 100, 1)}%</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSplitRow(i)}
                    className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`เอาแปลงที่ ${i + 1} ออก`}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  setSplitRows((rows) => [
                    ...rows,
                    { sub_plot_id: "", value: splitMode === "percent" && splitTotal < 100 ? String(Math.round((100 - splitTotal) * 100) / 100) : "" },
                  ])
                }
                disabled={splitRows.length >= subPlots.length}
                className="font-medium text-emerald-700 hover:underline disabled:opacity-40"
              >
                + เพิ่มแปลง
              </button>
              <span className={splitMode === "percent" && Math.abs(splitTotal - 100) > 0.01 ? "font-medium text-rose-700" : "text-emerald-800"}>
                {splitMode === "percent"
                  ? `รวม ${formatDecimal(splitTotal, 2)}% (ต้องได้ 100%)`
                  : `รวม ${formatDecimal(splitTotal, 2)} ตัน · แบ่งเงินตามสัดส่วนตัน`}
              </span>
            </div>
          </fieldset>
        ) : (
        <Field label="แปลงย่อย / ส่วนกลาง" htmlFor="exp-subplot" required>
          <select
            id="exp-subplot"
            required
            value={subPlotChoice}
            onChange={(e) => setSubPlotChoice(e.target.value)}
            className={inputClass}
            disabled={!values.plant_id}
          >
            <option value="" disabled>
              เลือกแปลงย่อย
            </option>
            <option value={OVERHEAD}>ส่วนกลาง Plant (ไม่ผูกกับแปลงย่อย)</option>
            {subPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {subPlots.length > 1 && (
            <button type="button" onClick={startSplit} className="mt-1 text-xs font-medium text-emerald-700 hover:underline">
              + แบ่งค่าใช้จ่ายนี้ให้หลายแปลง (ตาม % หรือ ตัน)
            </button>
          )}
        </Field>
        )}
        <Field label="หมวดค่าใช้จ่าย" htmlFor="exp-category" required>
          <select
            id="exp-category"
            required
            value={values.category}
            onChange={(e) => setValues((v) => ({ ...v, category: e.target.value }))}
            className={inputClass}
          >
            <option value="" disabled>
              เลือกหมวด
            </option>
            {(options.categories.includes(initial.category) || !initial.category
              ? options.categories
              : [...options.categories, initial.category]
            ).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ขั้นตอน" htmlFor="exp-stage">
          <select
            id="exp-stage"
            value={values.stage_name ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, stage_name: e.target.value || null }))}
            className={inputClass}
          >
            <option value="">ไม่ระบุ</option>
            {STAGES.map((s, i) => (
              <option key={s} value={s}>
                {i + 1}. {s}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {isFuel && (
        <fieldset className="space-y-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-amber-900">
            <Fuel className="size-4" aria-hidden /> รายละเอียดค่าน้ำมัน
          </legend>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="block text-sm font-medium text-slate-700" id="fuel-type-label">
                ชนิดน้ำมัน<span className="ml-0.5 text-rose-600">*</span>
              </p>
              <div role="radiogroup" aria-labelledby="fuel-type-label" className="grid grid-cols-2 gap-2">
                {FUEL_TYPES.map((t) => {
                  const on = values.fuel_type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setValues((v) => ({ ...v, fuel_type: t }))}
                      className={
                        on
                          ? "rounded-lg border-2 border-emerald-600 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"
                          : "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      }
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
            <Field
              label="ราคาน้ำมัน (บาท/ลิตร)"
              htmlFor="fuel-price"
              required
              hint={fuelPrice > 0 && totalAmount > 0 ? `≈ ${formatDecimal(totalAmount / fuelPrice, 1)} ลิตร จากยอด ${formatMoney(totalAmount)} บาท` : undefined}
            >
              <input
                id="fuel-price"
                inputMode="decimal"
                pattern="[0-9,]*\.?[0-9]{0,2}"
                value={fuelPriceText}
                onChange={(e) => setFuelPriceText(e.target.value)}
                className={`${inputClass} text-right tabular-nums`}
                placeholder="เช่น 32.94"
              />
            </Field>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">น้ำมันนี้ใช้เติมเครื่องจักรอะไร (ใส่จำนวนเงินของแต่ละเครื่อง)</p>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
              {machines.map((m, i) => {
                const val = parseMoney(allocText[m] ?? "");
                return (
                  <li key={m} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <label htmlFor={`fuel-m-${i}`} className="min-w-0 flex-1 text-sm text-slate-800">
                      {m}
                      {val > 0 && fuelPrice > 0 && (
                        <span className="block text-xs text-slate-500">≈ {formatDecimal(val / fuelPrice, 1)} ลิตร</span>
                      )}
                    </label>
                    {remaining > 0 && !val && (
                      <button
                        type="button"
                        onClick={() => setAllocText((a) => ({ ...a, [m]: String(remaining) }))}
                        className="shrink-0 rounded-md px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50"
                      >
                        ใส่ยอดที่เหลือ
                      </button>
                    )}
                    <input
                      id={`fuel-m-${i}`}
                      inputMode="decimal"
                      pattern="[0-9,]*\.?[0-9]{0,2}"
                      value={allocText[m] ?? ""}
                      onChange={(e) => setAllocText((a) => ({ ...a, [m]: e.target.value }))}
                      className={`${inputClass} w-32 shrink-0 text-right tabular-nums sm:w-40`}
                      placeholder="0.00"
                    />
                    {val > 0 && (
                      <div className="basis-full space-y-1.5 pb-1">
                        {isStock(m) ? (
                          <p className="text-xs text-amber-800">🛢️ เก็บเข้าแกลลอน/สต็อก · ยังไม่นับว่าใช้ จนกว่าจะกด &quot;เบิกน้ำมันจากแกลลอน&quot; ไปเติมรถ</p>
                        ) : (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`ใช้ ${m} ทำอะไร`}>
                          <span className="text-xs text-slate-600">ใช้ทำอะไร:</span>
                          {(options.purposes ?? []).map((p) => {
                            const on = purposeFor(m) === p.key;
                            return (
                              <button
                                key={p.key}
                                type="button"
                                aria-pressed={on}
                                onClick={() => setPurposeText((n) => ({ ...n, [m]: p.key }))}
                                className={`rounded-full px-2.5 py-1 text-xs ring-1 ring-inset ${on ? "bg-sky-700 text-white ring-sky-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
                              >
                                {p.label}
                              </button>
                            );
                          })}
                        </div>
                        )}
                        <input
                          aria-label={`หมายเหตุ ${m}`}
                          value={noteText[m] ?? ""}
                          maxLength={100}
                          onChange={(e) => setNoteText((n) => ({ ...n, [m]: e.target.value }))}
                          className={`${inputClass} py-1.5 text-xs`}
                          placeholder={isTractor(m) ? "หมายเหตุ (ไม่บังคับ) เช่น แปลงไหน ขนไปลูกค้ารายไหน" : "หมายเหตุ (ไม่บังคับ)"}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <dl
              aria-live="polite"
              className={`grid grid-cols-3 gap-2 rounded-lg px-3 py-2.5 text-sm ${overAllocated ? "bg-rose-600 text-white" : "bg-slate-900 text-white"}`}
            >
              <div>
                <dt className="text-xs opacity-75">ยอดค่าน้ำมัน</dt>
                <dd className="font-semibold tabular-nums">{formatMoney(totalAmount)}</dd>
              </div>
              <div>
                <dt className="text-xs opacity-75">แบ่งให้เครื่องจักรแล้ว</dt>
                <dd className="font-semibold tabular-nums">{formatMoney(allocated)}</dd>
              </div>
              <div className="text-right">
                <dt className="text-xs opacity-75">{overAllocated ? "เกินยอด" : "คงเหลือ"}</dt>
                <dd className="font-semibold tabular-nums">{formatMoney(Math.abs(remaining))}</dd>
              </div>
            </dl>
            {overAllocated && (
              <p role="alert" className="text-sm font-medium text-rose-700">
                ผลรวมเกินยอดค่าน้ำมันที่กรอกไว้ด้านบน {formatMoney(-remaining)} บาท ต้องแก้ให้ไม่เกินก่อนบันทึก
              </p>
            )}
            {!overAllocated && remaining > 0 && allocated > 0 && (
              <p className="text-xs text-slate-500">ยอดที่ยังไม่ได้แบ่ง จะนับเป็นค่าน้ำมันที่ไม่ระบุเครื่อง</p>
            )}
            {cutterHere > 0 && (
              <div aria-live="polite" className="rounded-lg border border-amber-300 bg-white px-3 py-2.5 text-sm">
                <p className="text-xs text-slate-500">ค่าตัด บาท/ตัน ของวันที่ {values.expense_date ? formatThaiShortDate(values.expense_date) : "–"}</p>
                {cutTonsDay > 0 ? (
                  <p className="text-slate-800">
                    <strong className="text-lg text-amber-800 tabular-nums">฿{formatMoney(cutFuelDay / cutTonsDay)}/ตัน</strong>
                    <span className="block text-xs text-slate-500">
                      น้ำมันรถตัดทั้งวัน {formatMoney(cutFuelDay)} บาท ÷{" "}
                      {cutDay?.tonSource === "delivery" ? "ตันที่ส่งลูกค้าทั้งวัน" : "ตันเก็บเกี่ยวทั้งวัน"} {formatDecimal(cutTonsDay, 3)} ตัน
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-slate-600">
                    ยังไม่มีตันของวันนี้ ระบบจะคำนวณให้เองเมื่อมีรายการขาย (หรือกิจกรรมเก็บเกี่ยวพร้อมตัน) ของวันเดียวกัน
                  </p>
                )}
              </div>
            )}
          </div>
        </fieldset>
      )}

      <Field label="รายละเอียด" htmlFor="exp-desc">
        <input
          id="exp-desc"
          value={values.description}
          onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
          className={inputClass}
          placeholder="เช่น ดีเซล 200 ลิตร, ค่าแรง 5 คน x 2 วัน"
        />
      </Field>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">รูปใบเสร็จ / สลิป</p>
        {hasReceipt ? (
          <div className="flex items-start gap-3">
            {preview ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={preview} alt="ตัวอย่างใบเสร็จ" className="size-24 rounded-lg border border-slate-200 object-cover" />
            ) : (
              <span className="grid size-24 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                <FileText className="size-8" aria-hidden />
              </span>
            )}
            <div className="space-y-2 text-xs text-slate-500">
              {receipt && receipt.file.size < receipt.originalSize && (
                <p>
                  ลดขนาดจาก {formatFileSize(receipt.originalSize)} เหลือ {formatFileSize(receipt.file.size)}
                </p>
              )}
              {receipt?.file.type === "application/pdf" && <p>ไฟล์ PDF ({formatFileSize(receipt.file.size)})</p>}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <Camera className="size-4" aria-hidden /> เปลี่ยนไฟล์
                  <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    setValues((v) => ({ ...v, receipt_url: null }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="size-4" aria-hidden /> เอาออก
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
            <span className="font-medium">{compressing ? "กำลังย่อขนาดรูป…" : "ถ่ายรูปใบเสร็จ หรือเลือกไฟล์ (รูป / PDF)"}</span>
            <span className="text-xs text-slate-400">รูปจะถูกย่อขนาดอัตโนมัติก่อนอัปโหลด</span>
            <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        )}
      </div>

      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending} disabled={compressing || (isFuel && overAllocated)}>
          {phase === "uploading" ? "กำลังอัปโหลดใบเสร็จ…" : phase === "saving" ? "กำลังบันทึก…" : "บันทึกค่าใช้จ่าย"}
        </Button>
      </FormActions>
    </form>
  );
}

function parseMoney(text: string): number {
  const n = Number(text.replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatMoney(n: number): string {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDecimal(n: number, digits: number): string {
  return n.toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
