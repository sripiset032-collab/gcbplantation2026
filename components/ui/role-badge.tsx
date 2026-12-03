import { ShieldCheck, Calculator, HardHat } from "lucide-react";
import clsx from "clsx";
import { ROLE_LABELS } from "@/lib/constants";
import type { Role } from "@/lib/types";

const STYLES: Record<Role, string> = {
  owner: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  admin: "bg-sky-50 text-sky-800 ring-sky-600/20",
  staff: "bg-slate-100 text-slate-700 ring-slate-500/20",
};

const ICONS = { owner: ShieldCheck, admin: Calculator, staff: HardHat } as const;

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  const Icon = ICONS[role];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        STYLES[role],
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {ROLE_LABELS[role]}
    </span>
  );
}
