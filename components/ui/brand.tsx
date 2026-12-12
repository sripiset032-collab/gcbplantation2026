import { Sprout } from "lucide-react";
import clsx from "clsx";

export function Brand({ compact = false, tone = "light" }: { compact?: boolean; /** "dark" = ตัวอักษรขาว ใช้บนเมนูสีเขียวเข้ม (step 31) */ tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  return (
    <div className="flex items-center gap-2.5">
      <span className={clsx("grid size-9 place-items-center rounded-xl shadow-sm", dark ? "bg-white/15 text-white ring-1 ring-white/25" : "bg-emerald-700 text-white")}>
        <Sprout className="size-5" aria-hidden />
      </span>
      <div className="leading-tight">
        <p className={clsx("font-semibold tracking-tight", dark ? "text-lg font-bold text-white" : "text-slate-900")}>GCB Plantation</p>
        {!compact && <p className={clsx("text-xs", dark ? "text-emerald-100/90" : "text-slate-500")}>ระบบบริหารแปลงพืชพลังงาน</p>}
      </div>
    </div>
  );
}
