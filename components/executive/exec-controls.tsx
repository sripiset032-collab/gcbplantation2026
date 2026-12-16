"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronDown, ListChecks, Loader2, Printer } from "lucide-react";
import { REPORT_SECTIONS } from "@/components/executive/sections";
import { ExportButtons } from "@/components/executive/export-buttons";
import type { PeriodMode } from "@/lib/executive";

export interface ControlsProps {
  plants: { code: string; label: string }[];
  plantCode: string | null;
  mode: PeriodMode;
  date: string;
  from: string;
  to: string;
  today: string;
  /** query string of the current filters (for report links) */
  query: string;
  /** base path, /dashboard */
  basePath: string;
}

const MODES: { key: PeriodMode; label: string }[] = [
  { key: "day", label: "Daily" },
  { key: "mtd", label: "MTD" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

/** Plant / date / period selectors + print & export buttons (inside the dark header). */
export function ExecControls(p: ControlsProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [from, setFrom] = useState(p.from);
  const [to, setTo] = useState(p.to);

  function go(next: Partial<{ plant: string | null; period: PeriodMode; date: string; from: string; to: string }>) {
    const q = new URLSearchParams();
    const plant = next.plant !== undefined ? next.plant : p.plantCode;
    const period = next.period ?? p.mode;
    if (plant) q.set("plant", plant);
    q.set("period", period);
    q.set("date", next.date ?? p.date);
    if (period === "custom") {
      q.set("from", next.from ?? from);
      q.set("to", next.to ?? to);
    }
    start(() => router.push(`${p.basePath}?${q.toString()}`, { scroll: false }));
  }

  const [picked, setPicked] = useState<Set<string>>(new Set(REPORT_SECTIONS.map((s) => s.key)));
  const hide = REPORT_SECTIONS.map((s) => s.key).filter((k) => !picked.has(k));
  const reportPath = `/reports/daily-executive?${p.query}${hide.length ? `&hide=${hide.join("-")}` : ""}`;
  const fileBase = `GCB_Plantation_Daily_Report_${p.date}`;
  const pdfHref = `/api/pdf?path=${encodeURIComponent(reportPath)}&name=${fileBase}`;
  const pngHref = `/api/pdf?format=png&path=${encodeURIComponent(reportPath)}&name=${fileBase}`;

  const pill = "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition";
  const field = "rounded-lg border-0 bg-white/95 px-2 py-1.5 text-xs font-semibold text-[#123D32] shadow-sm outline-none ring-1 ring-white/30 focus:ring-2 focus:ring-[#D4AF37]";

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <select aria-label="เลือก Plant" className={field} value={p.plantCode ?? ""} onChange={(e) => go({ plant: e.target.value || null })}>
        <option value="">ทุก Plant (All Plants)</option>
        {p.plants.map((x) => (
          <option key={x.code} value={x.code}>
            {x.label}
          </option>
        ))}
      </select>
      <input type="date" aria-label="วันที่รายงาน" className={field} value={p.date} max={p.today} onChange={(e) => e.target.value && go({ date: e.target.value })} />
      <div className="flex rounded-lg bg-white/10 p-0.5 ring-1 ring-white/20" role="tablist" aria-label="ช่วงเวลา">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={p.mode === m.key}
            onClick={() => go({ period: m.key })}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${p.mode === m.key ? "bg-[#D4AF37] text-[#123D32] shadow" : "text-white/85 hover:bg-white/10"}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {p.mode === "custom" && (
        <div className="flex items-center gap-1 text-xs text-white/80">
          <input type="date" aria-label="ตั้งแต่" className={field} value={from} max={p.today} onChange={(e) => setFrom(e.target.value)} />
          ถึง
          <input type="date" aria-label="ถึง" className={field} value={to} max={p.today} onChange={(e) => setTo(e.target.value)} />
          <button type="button" onClick={() => go({ from, to })} className={`${pill} bg-white text-[#064E3B] hover:bg-emerald-50`}>
            ใช้ช่วงนี้
          </button>
        </div>
      )}
      {pending && <Loader2 className="size-4 animate-spin text-white/80" aria-label="กำลังโหลด" />}
      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <details className="group relative">
          <summary className={`${pill} cursor-pointer list-none bg-white/12 text-white ring-1 ring-white/25 hover:bg-white/20`}>
            <ListChecks className="size-3.5" aria-hidden /> เลือกส่วนในรายงาน
            {hide.length > 0 && <span className="rounded-full bg-[#D4AF37] px-1.5 text-[10px] text-[#123D32]">ซ่อน {hide.length}</span>}
            <ChevronDown className="size-3.5 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-[#DCE5E1] bg-white p-3 text-[#172B36] shadow-xl">
            <p className="mb-1.5 text-sm font-semibold">ติ๊กส่วนที่จะใส่ใน PDF / PNG / Print</p>
            {REPORT_SECTIONS.map((s) => (
              <label key={s.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-emerald-50">
                <input
                  type="checkbox"
                  className="size-4 accent-[#0C7A55]"
                  checked={picked.has(s.key)}
                  onChange={(e) => {
                    const next = new Set(picked);
                    if (e.target.checked) next.add(s.key);
                    else if (next.size > 1) next.delete(s.key);
                    setPicked(next);
                  }}
                />
                {s.label}
              </label>
            ))}
            <p className="mt-1.5 text-[11px] text-slate-500">มีผลกับปุ่ม Print Preview, PDF และ PNG ข้าง ๆ นี้ (หน้าภาพรวมยังแสดงครบ)</p>
          </div>
        </details>
        <a href={reportPath} className={`${pill} bg-white/12 text-white ring-1 ring-white/25 hover:bg-white/20`}>
          <Printer className="size-3.5" aria-hidden /> Print Preview
        </a>
        <ExportButtons pdfHref={pdfHref} pngHref={pngHref} fileBase={fileBase} tone="dark" />
      </div>
    </div>
  );
}
