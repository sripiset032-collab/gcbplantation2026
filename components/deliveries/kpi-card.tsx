import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

export type KpiTone = "green" | "dark" | "amber" | "red" | "blue";

const TONE: Record<KpiTone, { icon: string; wave: string; ring: string }> = {
  green: { icon: "bg-[#E8F5EE] text-[#16A34A]", wave: "#16A34A", ring: "ring-[#16A34A]/40" },
  dark: { icon: "bg-[#E8F5EE] text-[#007F5F]", wave: "#007F5F", ring: "ring-[#007F5F]/40" },
  amber: { icon: "bg-amber-50 text-[#F59E0B]", wave: "#F59E0B", ring: "ring-amber-400/50" },
  red: { icon: "bg-red-50 text-[#DC2626]", wave: "#DC2626", ring: "ring-red-400/50" },
  blue: { icon: "bg-blue-50 text-blue-600", wave: "#2563EB", ring: "ring-blue-400/40" },
};

/**
 * การ์ดตัวเลขสรุป (step 28) — ไอคอน · หัวข้อ · ตัวเลขหลัก + หน่วย · ข้อมูลประกอบ
 * กดได้เมื่อมี onClick (ใช้กรองตาราง)
 */
export function KpiCard({
  icon: Icon,
  title,
  value,
  unit,
  sub,
  tone = "green",
  active = false,
  onClick,
  className,
  compact = false,
}: {
  className?: string;
  /** แถวที่สอง: เตี้ยกว่าเล็กน้อย */
  compact?: boolean;
  icon: LucideIcon;
  title: string;
  value: string;
  unit?: string;
  sub?: React.ReactNode;
  tone?: KpiTone;
  active?: boolean;
  onClick?: () => void;
}) {
  const t = TONE[tone];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": active } : {})}
      className={clsx(
        "relative flex min-w-0 items-center gap-4 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white px-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_16px_-6px_rgba(15,23,42,0.08)] transition",
        onClick && "hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(15,23,42,0.05),0_10px_24px_-8px_rgba(15,23,42,0.14)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007F5F]",
        compact ? "py-3" : "py-3.5 sm:py-5",
        active && clsx("ring-2", t.ring),
        className,
      )}
    >
      {/* คลื่นตกแต่งมุมขวาล่าง */}
      <svg className="pointer-events-none absolute right-0 bottom-0 h-16 w-48 opacity-[0.13]" viewBox="0 0 160 56" preserveAspectRatio="none" aria-hidden>
        <path d="M0 56 C40 40 70 52 100 30 C125 12 145 18 160 4 L160 56 Z" fill={t.wave} />
        <path d="M30 56 C70 44 100 54 130 36 C145 27 152 30 160 24 L160 56 Z" fill={t.wave} opacity="0.7" />
      </svg>
      <span className={clsx("relative grid shrink-0 place-items-center rounded-full", compact ? "size-11" : "size-12 sm:size-14", t.icon)}>
        <Icon className={compact ? "size-5" : "size-7"} strokeWidth={2} aria-hidden />
      </span>
      <span className="relative min-w-0">
        <span className="block truncate text-[13px] font-medium text-[#64748B]">{title}</span>
        <span className={clsx("mt-0.5 block truncate leading-tight font-bold tracking-tight text-[#0F172A] tabular-nums", compact ? "text-[24px]" : "text-[28px] 2xl:text-[32px]")}>
          {value}
          {unit && <span className="ml-1 text-base font-semibold text-[#64748B]">{unit}</span>}
        </span>
        {sub && <span className="mt-0.5 block truncate text-xs text-[#64748B]">{sub}</span>}
      </span>
    </Tag>
  );
}

export function KpiCardSkeleton() {
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <span className="size-12 animate-pulse rounded-full bg-slate-100" />
      <span className="flex-1 space-y-2">
        <span className="block h-3 w-24 animate-pulse rounded bg-slate-100" />
        <span className="block h-6 w-36 animate-pulse rounded bg-slate-200" />
        <span className="block h-3 w-16 animate-pulse rounded bg-slate-100" />
      </span>
    </div>
  );
}
