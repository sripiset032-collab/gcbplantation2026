"use client";

import { useMemo } from "react";
import clsx from "clsx";
import { Camera, ChevronDown, FileText, LoaderCircle, Receipt, Trash2, Users, Wrench } from "lucide-react";
import type { ActivityDetailsInput } from "@/app/(app)/activities/actions";
import { inputClass } from "@/components/ui/form";
import type { ActivityDetails, EvidenceStage } from "@/lib/activities";
import { formatThaiShortDate } from "@/lib/format";

/** Step 29b: ค่าในฟอร์ม (ตัวเลขเก็บเป็นข้อความระหว่างพิมพ์) */
export interface DetailsDraft {
  responsible_name: string;
  contractor: string;
  plan_end_date: string;
  actual_end_date: string;
  labor_count: string;
  labor_hours: string;
  machine_name: string;
  machine_hours: string;
  fuel_liters: string;
  water_m3: string;
  pump_hours: string;
  fertilizer_type: string;
  fertilizer_kg: string;
  result_note: string;
  issue_note: string;
  evidence: { stage: EvidenceStage; url: string }[];
  status_hold: "" | "ระงับชั่วคราว" | "ยกเลิก";
}

/** รูป/ไฟล์ที่เลือกแล้วแต่ยังไม่อัปโหลด (อัปโหลดตอนกดบันทึก) */
export interface PendingEvidence {
  key: string;
  stage: EvidenceStage;
  file: File;
  preview: string | null;
}

export interface ExpenseOption {
  id: string;
  date: string;
  category: string;
  amount: number;
  subPlotName: string | null;
  /** ผูกกับกิจกรรมอื่นอยู่แล้ว */
  takenByOther: boolean;
}

const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function detailsDraftOf(d: ActivityDetails | null): DetailsDraft {
  return {
    responsible_name: d?.responsibleName ?? "",
    contractor: d?.contractor ?? "",
    plan_end_date: d?.planEndDate ?? "",
    actual_end_date: d?.actualEndDate ?? "",
    labor_count: s(d?.laborCount),
    labor_hours: s(d?.laborHours),
    machine_name: d?.machineName ?? "",
    machine_hours: s(d?.machineHours),
    fuel_liters: s(d?.fuelLiters),
    water_m3: s(d?.waterM3),
    pump_hours: s(d?.pumpHours),
    fertilizer_type: d?.fertilizerType ?? "",
    fertilizer_kg: s(d?.fertilizerKg),
    result_note: d?.resultNote ?? "",
    issue_note: d?.issueNote ?? "",
    evidence: d?.evidence ?? [],
    status_hold: d?.statusHold ?? "",
  };
}

const toNum = (t: string): number | null => {
  const x = t.replace(/,/g, "").trim();
  if (!x) return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};

/** แปลงเป็นข้อมูลส่งเซิร์ฟเวอร์ · ช่องที่ไม่เกี่ยวกับประเภทงานนี้ส่งเป็นค่าว่าง */
export function detailsInputOf(d: DetailsDraft, kind: { watering: boolean; fertilizer: boolean }, evidence: { stage: EvidenceStage; url: string }[]): ActivityDetailsInput {
  return {
    responsible_name: d.responsible_name,
    contractor: d.contractor,
    plan_end_date: d.plan_end_date || null,
    actual_end_date: d.actual_end_date || null,
    labor_count: toNum(d.labor_count),
    labor_hours: toNum(d.labor_hours),
    machine_name: d.machine_name,
    machine_hours: toNum(d.machine_hours),
    fuel_liters: toNum(d.fuel_liters),
    water_m3: kind.watering ? toNum(d.water_m3) : null,
    pump_hours: kind.watering ? toNum(d.pump_hours) : null,
    fertilizer_type: kind.fertilizer ? d.fertilizer_type : "",
    fertilizer_kg: kind.fertilizer ? toNum(d.fertilizer_kg) : null,
    result_note: d.result_note,
    issue_note: d.issue_note,
    evidence,
    status_hold: d.status_hold,
  };
}

export const isFertilizerTask = (task: string) => /ปุ๋ย/.test(task);

const STAGE_LABEL: Record<EvidenceStage, string> = { before: "ก่อนทำ", during: "ระหว่างทำ", after: "หลังทำ", doc: "เอกสารแนบ" };

function Section({ title, icon: Icon, open, children, badge }: { title: string; icon: typeof Users; open?: boolean; children: React.ReactNode; badge?: string }) {
  return (
    <details open={open} className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-3 text-sm font-semibold text-slate-800 sm:px-4">
        <span className="flex items-center gap-2">
          <Icon className="size-4 text-emerald-700" aria-hidden /> {title}
          {badge && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">{badge}</span>}
        </span>
        <ChevronDown className="size-4 text-slate-400 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-3 py-3 sm:px-4">{children}</div>
    </details>
  );
}

function Txt({ id, label, value, onChange, placeholder, list }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; list?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs text-slate-600">
        {label}
      </label>
      <input id={id} value={value} list={list} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`${inputClass} py-2`} />
    </div>
  );
}

function Num({ id, label, value, onChange, unit }: { id: string; label: string; value: string; onChange: (v: string) => void; unit?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs text-slate-600">
        {label}
        {unit && <span className="text-slate-400"> ({unit})</span>}
      </label>
      <input id={id} type="text" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="–" className={`${inputClass} py-2 tabular-nums`} />
    </div>
  );
}

/**
 * Step 29b: ส่วนเพิ่มของฟอร์มบันทึกกิจกรรม — ผู้รับผิดชอบ/ผู้รับเหมา, กำหนดเวลา, ทรัพยากร (แสดงช่องตามประเภทงาน),
 * ผลการทำงาน, หลักฐาน ก่อน/ระหว่าง/หลัง และผูกบิลค่าใช้จ่ายเดิม (ไม่บันทึกเงินซ้ำ)
 */
export function ActivityExtraFields({
  value,
  onChange,
  pending,
  onAddEvidence,
  onRemovePending,
  compressing,
  taskName,
  isHarvest,
  doneRai,
  machines,
  people,
  contractors,
  expenseOptions,
  expenseIds,
  onExpenseIds,
  linksReady,
}: {
  value: DetailsDraft;
  onChange: (patch: Partial<DetailsDraft>) => void;
  pending: PendingEvidence[];
  onAddEvidence: (stage: EvidenceStage, files: FileList | null) => void;
  onRemovePending: (key: string) => void;
  compressing: boolean;
  taskName: string;
  isHarvest: boolean;
  doneRai: number;
  machines: string[];
  people: string[];
  contractors: string[];
  expenseOptions: ExpenseOption[];
  expenseIds: string[];
  onExpenseIds: (ids: string[]) => void;
  linksReady: boolean;
}) {
  const watering = /ให้น้ำ|รดน้ำ|สูบน้ำ/.test(taskName);
  const fertilizer = isFertilizerTask(taskName);
  const kg = toNum(value.fertilizer_kg);
  const m3 = toNum(value.water_m3);
  const resCount = [value.labor_count, value.labor_hours, value.machine_name, value.machine_hours, value.fuel_liters, value.water_m3, value.pump_hours, value.fertilizer_kg].filter(Boolean).length;
  const linked = useMemo(() => new Set(expenseIds), [expenseIds]);
  const linkedTotal = expenseOptions.filter((x) => linked.has(x.id)).reduce((t, x) => t + x.amount, 0);

  return (
    <div className="space-y-2">
      <datalist id="act-machines">
        {machines.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="act-people">
        {people.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="act-contractors">
        {contractors.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>

      <Section title="ผู้รับผิดชอบ & กำหนดเวลา" icon={Users} open={Boolean(value.responsible_name || value.contractor || value.plan_end_date || value.status_hold)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Txt id="d-resp" label="ผู้รับผิดชอบ" value={value.responsible_name} onChange={(v) => onChange({ responsible_name: v })} list="act-people" placeholder="ชื่อหัวหน้างาน" />
          <Txt id="d-con" label="ผู้รับเหมา (ถ้ามี)" value={value.contractor} onChange={(v) => onChange({ contractor: v })} list="act-contractors" placeholder="ชื่อผู้รับเหมา / ทีม" />
          <div className="space-y-1">
            <label htmlFor="d-pend" className="block text-xs text-slate-600">
              วันครบกำหนด (สิ้นสุดตามแผน)
            </label>
            <input id="d-pend" type="date" value={value.plan_end_date} onChange={(e) => onChange({ plan_end_date: e.target.value })} className={`${inputClass} py-2`} />
          </div>
          <div className="space-y-1">
            <label htmlFor="d-aend" className="block text-xs text-slate-600">
              วันเสร็จจริง
            </label>
            <input id="d-aend" type="date" value={value.actual_end_date} onChange={(e) => onChange({ actual_end_date: e.target.value })} className={`${inputClass} py-2`} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="d-hold" className="block text-xs text-slate-600">
              ระงับ / ยกเลิกงาน
            </label>
            <select id="d-hold" value={value.status_hold} onChange={(e) => onChange({ status_hold: e.target.value as DetailsDraft["status_hold"] })} className={`${inputClass} py-2`}>
              <option value="">ไม่ระงับ (ใช้สถานะด้านบน)</option>
              <option value="ระงับชั่วคราว">ระงับชั่วคราว</option>
              <option value="ยกเลิก">ยกเลิก</option>
            </select>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">ถ้ามีวันครบกำหนด ระบบใช้วันนี้คิด “ล่าช้า” แทนวันที่ตามแผน · งานที่ระงับ/ยกเลิกจะไม่นับเป็นงานล่าช้า</p>
      </Section>

      <Section title="ทรัพยากรที่ใช้" icon={Wrench} open={resCount > 0 || watering || fertilizer} badge={resCount ? `${resCount} ช่อง` : undefined}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Num id="d-lc" label="จำนวนแรงงาน" unit="คน" value={value.labor_count} onChange={(v) => onChange({ labor_count: v.replace(/[.,]/g, "") })} />
          <Num id="d-lh" label="ชั่วโมงแรงงานรวม" unit="คน-ชม." value={value.labor_hours} onChange={(v) => onChange({ labor_hours: v })} />
          <Txt id="d-mn" label="เครื่องจักร" value={value.machine_name} onChange={(v) => onChange({ machine_name: v })} list="act-machines" placeholder="เลือกหรือพิมพ์" />
          <Num id="d-mh" label={isHarvest ? "ชั่วโมงตัด (เครื่อง)" : "ชั่วโมงเครื่องจักร"} unit="ชม." value={value.machine_hours} onChange={(v) => onChange({ machine_hours: v })} />
          <Num id="d-fl" label="น้ำมันที่ใช้" unit="ลิตร" value={value.fuel_liters} onChange={(v) => onChange({ fuel_liters: v })} />
          {watering && (
            <>
              <Num id="d-wm" label="ปริมาณน้ำ" unit="ลบ.ม." value={value.water_m3} onChange={(v) => onChange({ water_m3: v })} />
              <Num id="d-ph" label="ชั่วโมงเครื่องสูบน้ำ" unit="ชม." value={value.pump_hours} onChange={(v) => onChange({ pump_hours: v })} />
            </>
          )}
          {fertilizer && (
            <>
              <Txt id="d-ft" label="ชนิดปุ๋ย / สูตร" value={value.fertilizer_type} onChange={(v) => onChange({ fertilizer_type: v })} placeholder="เช่น 46-0-0" />
              <Num id="d-fk" label="ปริมาณปุ๋ย" unit="กก." value={value.fertilizer_kg} onChange={(v) => onChange({ fertilizer_kg: v })} />
            </>
          )}
        </div>
        {(watering && m3 !== null && doneRai > 0) || (fertilizer && kg !== null && doneRai > 0) ? (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900 tabular-nums">
            {watering && m3 !== null && doneRai > 0 && <>น้ำ {(m3 / doneRai).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ลบ.ม./ไร่ </>}
            {fertilizer && kg !== null && doneRai > 0 && <>อัตราใช้ปุ๋ย {(kg / doneRai).toLocaleString("th-TH", { maximumFractionDigits: 2 })} กก./ไร่</>}
            <span className="text-sky-700"> (คิดจากไร่ที่ทำจริง {doneRai.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ไร่)</span>
          </p>
        ) : null}
        <p className="text-[11px] text-slate-500">1 รายการกิจกรรม = งานของวันนั้น · จำนวนแรงงานใช้คิด “ไร่ต่อคน-วัน” · ค่าใช้จ่ายไม่ต้องกรอกที่นี่ ให้ผูกบิลจากหน้าค่าใช้จ่ายด้านล่าง</p>
      </Section>

      <Section title="ผลการทำงาน & ปัญหา" icon={FileText} open={Boolean(value.result_note || value.issue_note)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="d-rn" className="block text-xs text-slate-600">
              รายละเอียดผลการดำเนินงาน
            </label>
            <textarea id="d-rn" rows={3} value={value.result_note} onChange={(e) => onChange({ result_note: e.target.value })} className={inputClass} />
          </div>
          <div className="space-y-1">
            <label htmlFor="d-in" className="block text-xs text-slate-600">
              ปัญหาและอุปสรรค
            </label>
            <textarea id="d-in" rows={3} value={value.issue_note} onChange={(e) => onChange({ issue_note: e.target.value })} className={inputClass} />
          </div>
        </div>
      </Section>

      <Section title="หลักฐาน ก่อน / ระหว่าง / หลังทำ" icon={Camera} open={value.evidence.length + pending.length > 0} badge={value.evidence.length + pending.length ? `${value.evidence.length + pending.length} ไฟล์` : undefined}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(STAGE_LABEL) as EvidenceStage[]).map((st) => {
            const saved = value.evidence.filter((e) => e.stage === st);
            const waiting = pending.filter((p) => p.stage === st);
            return (
              <div key={st} className="space-y-2 rounded-lg bg-slate-50 p-2">
                <p className="text-xs font-medium text-slate-700">{STAGE_LABEL[st]}</p>
                <div className="flex flex-wrap gap-1.5">
                  {saved.map((e) => (
                    <span key={e.url} className="relative">
                      {/\.pdf($|\?)/i.test(e.url) ? (
                        <a href={e.url} target="_blank" rel="noreferrer" className="grid size-14 place-items-center rounded-md border border-slate-200 bg-white text-[10px] text-slate-600">
                          PDF
                        </a>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={e.url} alt={STAGE_LABEL[st]} className="size-14 rounded-md border border-slate-200 object-cover" />
                      )}
                      <button
                        type="button"
                        aria-label="เอาออก"
                        onClick={() => onChange({ evidence: value.evidence.filter((x) => x.url !== e.url) })}
                        className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-rose-600 shadow ring-1 ring-slate-200"
                      >
                        <Trash2 className="size-3" aria-hidden />
                      </button>
                    </span>
                  ))}
                  {waiting.map((p) => (
                    <span key={p.key} className="relative">
                      {p.preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.preview} alt="รอนำขึ้น" className="size-14 rounded-md border-2 border-dashed border-emerald-400 object-cover" />
                      ) : (
                        <span className="grid size-14 place-items-center rounded-md border-2 border-dashed border-emerald-400 bg-white text-[10px] text-slate-600">PDF</span>
                      )}
                      <button type="button" aria-label="เอาออก" onClick={() => onRemovePending(p.key)} className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-rose-600 shadow ring-1 ring-slate-200">
                        <Trash2 className="size-3" aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
                <label className="flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white text-xs font-medium text-slate-600 hover:border-emerald-500">
                  {compressing ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Camera className="size-4" aria-hidden />}
                  {st === "doc" ? "แนบไฟล์ / PDF" : "ถ่าย/เลือกรูป"}
                  <input
                    type="file"
                    multiple
                    accept={st === "doc" ? "image/*,application/pdf" : "image/*"}
                    {...(st === "doc" ? {} : { capture: "environment" as const })}
                    className="sr-only"
                    onChange={(e) => {
                      onAddEvidence(st, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">รูปย่อขนาดก่อนอัปโหลด และนำขึ้นตอนกดบันทึก · เก็บในที่เก็บไฟล์หลักฐานเดิมของระบบ</p>
      </Section>

      <Section title="ค่าใช้จ่ายที่เกี่ยวข้อง (ผูกบิลเดิม)" icon={Receipt} open={expenseIds.length > 0} badge={expenseIds.length ? `${expenseIds.length} บิล · ฿${Math.round(linkedTotal).toLocaleString("th-TH")}` : undefined}>
        {!linksReady ? (
          <p className="text-xs text-slate-500">ยังไม่ได้รัน SQL step 29b จึงยังผูกบิลไม่ได้</p>
        ) : expenseOptions.length === 0 ? (
          <p className="text-xs text-slate-500">ไม่พบบิลของ Plant นี้ในช่วง 30 วันรอบวันที่ทำงาน (บันทึกบิลที่หน้า “บันทึกค่าใช้จ่าย” ก่อน)</p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-1.5">
            {expenseOptions.map((x) => {
              const on = linked.has(x.id);
              return (
                <li key={x.id}>
                  <label className={clsx("flex items-center gap-2 rounded-md px-2 py-2 text-sm", x.takenByOther ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-white", on && "bg-emerald-100 text-emerald-900")}>
                    <input
                      type="checkbox"
                      className="size-4 accent-emerald-700"
                      checked={on}
                      disabled={x.takenByOther && !on}
                      onChange={() => onExpenseIds(on ? expenseIds.filter((i) => i !== x.id) : [...expenseIds, x.id])}
                    />
                    <span className="w-20 shrink-0 text-xs text-slate-500 tabular-nums">{formatThaiShortDate(x.date)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {x.category}
                      {x.subPlotName && <span className="text-xs text-slate-500"> · {x.subPlotName}</span>}
                      {x.takenByOther && <span className="text-xs text-slate-500"> · ผูกกับกิจกรรมอื่นแล้ว</span>}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">฿{Math.round(x.amount).toLocaleString("th-TH")}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-[11px] text-slate-500">1 บิลผูกได้ 1 กิจกรรม เพื่อไม่ให้นับเงินซ้ำ · ค่าหญ้าอัตโนมัติไม่แสดงที่นี่</p>
      </Section>
    </div>
  );
}
