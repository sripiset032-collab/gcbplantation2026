"use client";

import { useState } from "react";
import clsx from "clsx";
import { CalendarDays, ChevronDown, Layers, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { ACTIVITY_STATUSES, STAGES } from "@/lib/constants";
import { DERIVED_LABEL, monthEnd, presetRange, type ActFilters, type DatePreset } from "@/lib/activity-dashboard";

const control =
  "block h-10 w-full min-w-0 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none transition focus:border-[#007F5F] focus:ring-4 focus:ring-[#007F5F]/10";

const MONTH_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Step 29: ตัวกรองรวมของหน้า — คุม KPI กราฟ ตาราง และแท็บอื่น ๆ ไปพร้อมกัน */
export function ActFilterBar({
  value,
  onChange,
  onClear,
  today,
  subPlots,
  tasks,
  creators,
  responsibles = [],
  contractors = [],
  detailsReady = false,
  resultCount,
  totalCount,
}: {
  responsibles?: string[];
  contractors?: string[];
  detailsReady?: boolean;
  value: ActFilters;
  onChange: (patch: Partial<ActFilters>) => void;
  onClear: () => void;
  today: string;
  subPlots: { id: string; label: string }[];
  tasks: string[];
  creators: string[];
  resultCount: number;
  totalCount: number;
}) {
  const [open, setOpen] = useState(false);
  const year = value.from && value.to && value.from.slice(0, 4) === value.to.slice(0, 4) ? value.from.slice(0, 4) : "";
  const month = year && value.from.slice(5, 7) === value.to.slice(5, 7) && value.from.endsWith("-01") && value.to === monthEnd(value.from) ? value.from.slice(5, 7) : "";
  const thisYear = Number(today.slice(0, 4));
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2];
  const active =
    value.preset !== "" || value.from || value.to || value.subPlot || value.stage !== "" || value.task || value.status || value.creator || value.responsible || value.contractor || value.source || value.flag || value.search;

  const preset = (p: DatePreset) => onChange({ preset: p, ...presetRange(p, today) });
  // เดือนล่าสุด 12 เดือน สำหรับตัวเลือกด่วนแถวบน (ตามภาพตัวอย่าง)
  const recentMonths = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    const from = d.toISOString().slice(0, 10);
    return { from, label: `${MONTH_FULL[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}` };
  });
  const monthValue = value.from && value.to === monthEnd(value.from) && value.from.endsWith("-01") ? value.from : "";
  const quick: { label: string; on: boolean; run: () => void }[] = [
    { label: "วันนี้", on: value.preset === "today", run: () => preset(value.preset === "today" ? "" : "today") },
    { label: "สัปดาห์นี้", on: value.preset === "week", run: () => preset(value.preset === "week" ? "" : "week") },
    { label: "เดือนนี้", on: value.preset === "month", run: () => preset(value.preset === "month" ? "" : "month") },
    { label: "กำลังดำเนินการ", on: value.status === "active", run: () => onChange({ status: value.status === "active" ? "" : "active" }) },
    { label: "งานล่าช้า", on: value.status === "overdue", run: () => onChange({ status: value.status === "overdue" ? "" : "overdue" }) },
    { label: "งานที่ต้องทำถัดไป", on: value.status === "next", run: () => onChange({ status: value.status === "next" ? "" : "next", preset: "", from: "", to: "" }) },
  ];

  return (
    <section aria-label="ตัวกรอง" className="rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
      <div className="mb-2 grid gap-2 sm:grid-cols-3">
        <label className="relative">
          <span className="sr-only">เดือน</span>
          <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" aria-hidden />
          <select
            className={`${control} pl-9 font-medium`}
            value={monthValue}
            onChange={(e) => (e.target.value ? onChange({ preset: e.target.value === `${today.slice(0, 7)}-01` ? "month" : "custom", from: e.target.value, to: monthEnd(e.target.value) }) : onChange({ preset: "", from: "", to: "" }))}
          >
            <option value="">เดือน : ทุกช่วงเวลา</option>
            {!monthValue && (value.from || value.to) && <option value="" disabled>เดือน : ช่วงที่เลือกเอง</option>}
            {recentMonths.map((m) => (
              <option key={m.from} value={m.from}>
                เดือน : {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="relative">
          <span className="sr-only">แปลงย่อย</span>
          <Layers className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" aria-hidden />
          <select className={`${control} pl-9 font-medium`} value={value.subPlot} onChange={(e) => onChange({ subPlot: e.target.value })}>
            <option value="">ทุกแปลงย่อย</option>
            {subPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <select aria-label="ขั้นตอนงาน" className={`${control} font-medium`} value={value.stage} onChange={(e) => onChange({ stage: e.target.value })}>
          <option value="">ทุกขั้นตอนงาน</option>
          {STAGES.map((s, i) => (
            <option key={s} value={i}>
              {i + 1}. {s}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">ค้นหา</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#94A3B8]" aria-hidden />
          <input value={value.search} onChange={(e) => onChange({ search: e.target.value })} placeholder="ค้นหาชื่องาน / แปลง / ผู้บันทึก" className={`${control} pl-9`} />
        </label>
        <div className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 [scrollbar-width:none] sm:flex-wrap" role="group" aria-label="ตัวกรองด่วน">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={q.run}
              aria-pressed={q.on}
              className={clsx(
                "h-10 rounded-xl border px-3 text-sm font-medium whitespace-nowrap transition",
                q.on ? "border-[#007F5F] bg-[#007F5F] text-white" : "border-[#E2E8F0] bg-white text-[#334155] hover:border-[#007F5F]/40 hover:bg-[#E8F5EE]",
              )}
            >
              {q.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#334155] hover:bg-slate-50"
        >
          <SlidersHorizontal className="size-4" aria-hidden /> ตัวกรองเพิ่มเติม
          <ChevronDown className={clsx("size-4 transition", open && "rotate-180")} aria-hidden />
        </button>
      </div>

      <div className={clsx("mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6", !open && "hidden")}>
        <select aria-label="ปี" className={control} value={year} onChange={(e) => (e.target.value ? onChange({ preset: "custom", from: `${e.target.value}-01-01`, to: `${e.target.value}-12-31` }) : onChange({ preset: "", from: "", to: "" }))}>
          <option value="">ทุกปี</option>
          {years.map((y) => (
            <option key={y} value={y}>
              ปี {y + 543}
            </option>
          ))}
        </select>
        <select
          aria-label="เดือน"
          className={control}
          value={month}
          onChange={(e) => {
            const y = year || String(thisYear);
            if (!e.target.value) return onChange({ preset: "custom", from: `${y}-01-01`, to: `${y}-12-31` });
            const from = `${y}-${e.target.value}-01`;
            onChange({ preset: "custom", from, to: monthEnd(from) });
          }}
        >
          <option value="">ทุกเดือน</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, "0")}>
              {m}
            </option>
          ))}
        </select>
        <label className="relative">
          <span className="sr-only">ตั้งแต่วันที่</span>
          <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#94A3B8]" aria-hidden />
          <input type="date" className={`${control} pl-9`} value={value.from} onChange={(e) => onChange({ preset: "custom", from: e.target.value })} />
        </label>
        <label className="relative">
          <span className="sr-only">ถึงวันที่</span>
          <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#94A3B8]" aria-hidden />
          <input type="date" className={`${control} pl-9`} value={value.to} onChange={(e) => onChange({ preset: "custom", to: e.target.value })} />
        </label>
        <select aria-label="ประเภทงาน" className={control} value={value.task} onChange={(e) => onChange({ task: e.target.value })}>
          <option value="">ทุกประเภทงาน</option>
          {tasks.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select aria-label="สถานะ" className={control} value={value.status} onChange={(e) => onChange({ status: e.target.value })}>
          <option value="">ทุกสถานะ</option>
          <optgroup label="สถานะที่คำนวณ (ตามวันแผน)">
            {(Object.keys(DERIVED_LABEL) as (keyof typeof DERIVED_LABEL)[]).map((k) => (
              <option key={k} value={k}>
                {DERIVED_LABEL[k]}
              </option>
            ))}
            <option value="next">งานที่ต้องทำถัดไป</option>
          </optgroup>
          <optgroup label="สถานะที่บันทึกไว้">
            {ACTIVITY_STATUSES.map((s) => (
              <option key={s} value={`db:${s}`}>
                {s} (ตามที่บันทึก)
              </option>
            ))}
          </optgroup>
        </select>
        <select aria-label="ผู้บันทึก" className={control} value={value.creator} onChange={(e) => onChange({ creator: e.target.value })}>
          <option value="">ผู้บันทึกทุกคน</option>
          {creators.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select aria-label="ที่มา" className={control} value={value.source} onChange={(e) => onChange({ source: e.target.value as ActFilters["source"] })}>
          <option value="">ทุกที่มา</option>
          <option value="manual">บันทึกเอง</option>
          <option value="delivery">อัตโนมัติจากการส่งมอบ</option>
        </select>
        {detailsReady ? (
          <>
            <select aria-label="ผู้รับผิดชอบ" className={control} value={value.responsible} onChange={(e) => onChange({ responsible: e.target.value })}>
              <option value="">ผู้รับผิดชอบทุกคน</option>
              {responsibles.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select aria-label="ผู้รับเหมา" className={control} value={value.contractor} onChange={(e) => onChange({ contractor: e.target.value })}>
              <option value="">ผู้รับเหมาทุกราย</option>
              {contractors.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </>
        ) : (
          <p className="flex items-center text-xs text-[#64748B] sm:col-span-2">ผู้รับผิดชอบ / ผู้รับเหมา: ใช้ได้หลังรัน SQL step 29b</p>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
        <span>
          แสดง <b className="text-[#0F172A] tabular-nums">{resultCount.toLocaleString("th-TH")}</b> จาก {totalCount.toLocaleString("th-TH")} กิจกรรม
          {value.from || value.to ? ` · ช่วงวันที่ ${value.from || "…"} ถึง ${value.to || "…"}` : " · ทุกช่วงเวลา"}
          {value.flag === "dup" && " · เฉพาะที่อาจบันทึกซ้ำ"}
          {value.flag === "noplan" && " · เฉพาะที่ไม่มีแผน"}
        </span>
        {active && (
          <button type="button" onClick={onClear} className="inline-flex items-center gap-1 font-medium text-[#007F5F] hover:underline">
            <RotateCcw className="size-3.5" aria-hidden /> ล้างตัวกรอง
          </button>
        )}
      </div>
    </section>
  );
}
