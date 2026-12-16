"use client";

import clsx from "clsx";
import { DELAY_CAUSES } from "@/lib/delay-causes";

/** Step 49: one-tap chips for why the work is late / not as planned. */
export function DelayCausePicker({ value, onChange, required = true }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-slate-600">
        ติดปัญหาอะไร / ทำไมล่าช้า{required ? <span className="text-red-600"> *</span> : " (ถ้ามี)"}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {DELAY_CAUSES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(value === c ? "" : c)}
            className={clsx(
              "rounded-full border px-3 py-1.5 text-xs font-medium",
              value === c ? "border-red-500 bg-red-600 text-white" : "border-slate-300 bg-white text-slate-700",
            )}
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}
