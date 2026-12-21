"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";

/**
 * Area input as ไร่ / งาน / ตารางวา. 1 ไร่ = 4 งาน = 400 ตร.วา.
 * The value in and out is still total rai as a decimal string (e.g. "2.3375"),
 * so callers and the database keep working in rai.
 */

export const WA_PER_RAI = 400;
export const WA_PER_NGAN = 100;

type Parts = { rai: string; ngan: string; wa: string };

const clean = (s: string) => s.replace(/,/g, "").trim();
const num = (s: string) => {
  const n = Number(clean(s));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** total rai → ไร่/งาน/ตร.วา strings ("" when the value is empty) */
export function raiToParts(value: string | number | null | undefined): Parts {
  if (value === null || value === undefined || clean(String(value)) === "") return { rai: "", ngan: "", wa: "" };
  const total = Number(clean(String(value)));
  if (!Number.isFinite(total) || total <= 0) return { rai: total === 0 ? "0" : "", ngan: "", wa: "" };
  let wa = Math.round(total * WA_PER_RAI * 100) / 100; // total in ตร.วา, 2 decimals
  const rai = Math.floor((wa + 1e-9) / WA_PER_RAI);
  wa -= rai * WA_PER_RAI;
  const ngan = Math.floor((wa + 1e-9) / WA_PER_NGAN);
  wa = Math.round((wa - ngan * WA_PER_NGAN) * 100) / 100;
  return { rai: rai ? String(rai) : "", ngan: ngan ? String(ngan) : "", wa: wa ? String(wa) : "" };
}

/** ไร่/งาน/ตร.วา → total rai (number) */
export function partsToRai(p: Parts): number {
  return num(p.rai) + num(p.ngan) / 4 + num(p.wa) / WA_PER_RAI;
}

function partsToValue(p: Parts): string {
  if (clean(p.rai) === "" && clean(p.ngan) === "" && clean(p.wa) === "") return "";
  const t = Math.round(partsToRai(p) * 10000) / 10000;
  return String(t);
}

/** "2 ไร่ 1 งาน 35 ตร.วา" */
export function formatRaiNganWa(value: string | number | null | undefined): string {
  const p = raiToParts(value);
  const out: string[] = [];
  if (p.rai) out.push(`${Number(p.rai).toLocaleString("th-TH")} ไร่`);
  if (p.ngan) out.push(`${p.ngan} งาน`);
  if (p.wa) out.push(`${p.wa} ตร.วา`);
  return out.join(" ") || "0 ไร่";
}

export function RaiInput({
  id,
  value,
  onChange,
  label,
  size = "md",
  showTotal = true,
  placeholder,
  className,
}: {
  id?: string;
  /** total rai as a decimal string */
  value: string;
  onChange: (rai: string) => void;
  /** used for aria-labels of the three boxes */
  label?: string;
  size?: "sm" | "md" | "lg";
  showTotal?: boolean;
  /** hint shown in the ไร่ box, e.g. "จาก 5" */
  placeholder?: string;
  className?: string;
}) {
  const [parts, setParts] = useState<Parts>(() => raiToParts(value));
  const lastEmitted = useRef<string>(value);

  // Reset the boxes when the value is changed from outside (e.g. "ใช้พื้นที่จากแผนที่", edit another row)
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setParts(raiToParts(value));
    }
  }, [value]);

  const set = (k: keyof Parts) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/[^\d.]/g, "");
    const next = { ...parts, [k]: v };
    setParts(next);
    const out = partsToValue(next);
    lastEmitted.current = out;
    onChange(out);
  };

  const total = partsToRai(parts);
  const over = num(parts.ngan) >= 4 || num(parts.wa) >= WA_PER_NGAN;
  const box = clsx(
    "block w-full min-w-0 rounded-lg border border-slate-300 bg-white text-right tabular-nums text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100",
    size === "sm" ? "px-2 py-1.5 text-sm" : size === "lg" ? "px-2.5 py-2.5 text-lg" : "px-2.5 py-2 text-sm",
  );
  const unit = clsx("shrink-0 text-slate-500", size === "sm" ? "text-[11px]" : "text-xs");
  const lbl = label ? `${label} ` : "";

  return (
    <div className={clsx("space-y-1", className)}>
      <div className="grid grid-cols-[1.3fr_1fr_1.2fr] gap-1.5">
        <label className="flex items-center gap-1">
          <input id={id} inputMode="numeric" aria-label={`${lbl}ไร่`} className={box} value={parts.rai} onChange={set("rai")} placeholder={placeholder ?? "0"} />
          <span className={unit}>ไร่</span>
        </label>
        <label className="flex items-center gap-1">
          <input inputMode="numeric" aria-label={`${lbl}งาน`} className={box} value={parts.ngan} onChange={set("ngan")} placeholder="0" />
          <span className={unit}>งาน</span>
        </label>
        <label className="flex items-center gap-1">
          <input inputMode="decimal" aria-label={`${lbl}ตารางวา`} className={box} value={parts.wa} onChange={set("wa")} placeholder="0" />
          <span className={unit}>ตร.วา</span>
        </label>
      </div>
      {showTotal && (total > 0 || over) && (
        <p className={clsx("text-right text-xs tabular-nums", over ? "text-amber-700" : "text-emerald-700")}>
          = <b>{total.toLocaleString("th-TH", { maximumFractionDigits: 4 })}</b> ไร่
          {over && " · ระบบปัดรวมให้แล้ว (4 งาน = 1 ไร่, 100 ตร.วา = 1 งาน)"}
        </p>
      )}
    </div>
  );
}
