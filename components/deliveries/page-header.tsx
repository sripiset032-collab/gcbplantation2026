import type { LucideIcon } from "lucide-react";

/** หัวหน้าแบบมีไอคอน (step 28): ไอคอน | หัวข้อ + บรรทัดรอง · ปุ่มด้านขวา */
export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#16A34A] to-[#007F5F] text-white shadow-[0_6px_16px_-6px_rgba(0,127,95,0.55)]">
          <Icon className="size-7" aria-hidden />
        </span>
        <span className="hidden h-12 w-px bg-[#E2E8F0] sm:block" aria-hidden />
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#0F172A] sm:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-0.5 truncate text-[15px] text-[#64748B]">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex w-full items-center gap-2 sm:w-auto">{actions}</div>}
    </div>
  );
}
