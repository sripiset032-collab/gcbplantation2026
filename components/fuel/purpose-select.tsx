"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import clsx from "clsx";
import { setFuelUsePurpose } from "@/app/(app)/fuel/draw-actions";
import { purposeInfo, UNKNOWN_PURPOSE, type FuelPurpose } from "@/lib/fuel";

/** Step 30c: เลือก/เปลี่ยนงานของน้ำมันรายการเดิม บันทึกทันทีที่เลือก */
export function PurposeSelect({
  source,
  id,
  machine,
  purpose,
  purposes,
  readOnly = false,
}: {
  /** step 43: ไม่ใช่ PM = แสดงชื่องานอย่างเดียว */
  readOnly?: boolean;
  source: "bill" | "draw";
  id: string;
  machine: string;
  purpose: string;
  purposes: FuelPurpose[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(purpose);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const info = purposeInfo(value, purposes);
  const options = purposes.some((p) => p.key === value) || value === UNKNOWN_PURPOSE ? purposes : [info, ...purposes];
  if (readOnly) return <span className="text-xs text-slate-700">{info.label}</span>;

  function change(next: string) {
    if (!next || next === value) return;
    const prev = value;
    setValue(next);
    setError(null);
    start(async () => {
      const r = await setFuelUsePurpose({ source, id, machine, purpose: next });
      if (!r.ok) {
        setValue(prev);
        setError(r.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <span className="inline-flex items-center gap-1">
      <select
        aria-label={`ใช้ ${machine} ทำอะไร`}
        value={value === UNKNOWN_PURPOSE ? "" : value}
        disabled={pending}
        onChange={(e) => change(e.target.value)}
        className={clsx("cursor-pointer rounded-full border-0 py-0.5 pr-6 pl-2 text-xs ring-1 ring-inset ring-black/5", info.tone)}
      >
        {value === UNKNOWN_PURPOSE && <option value="">ไม่ระบุ · เลือกงาน…</option>}
        {options.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
            {p.forCut ? " (หารตัน)" : ""}
          </option>
        ))}
      </select>
      {pending && <LoaderCircle className="size-3.5 animate-spin text-slate-400" aria-hidden />}
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </span>
  );
}
