import { Sprout } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-emerald-700 text-white shadow-sm">
        <Sprout className="size-5" aria-hidden />
      </span>
      <div className="leading-tight">
        <p className="font-semibold tracking-tight text-slate-900">GCB Plantation</p>
        {!compact && (
          <p className="text-xs text-slate-500">ระบบบริหารแปลงพืชพลังงาน</p>
        )}
      </div>
    </div>
  );
}
