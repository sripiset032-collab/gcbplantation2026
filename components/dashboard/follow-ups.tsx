import Link from "next/link";
import clsx from "clsx";
import { ChevronRight, ClipboardCheck, Coins, FileWarning, Sprout, Target, Truck, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/dashboard/overview-charts";

export interface FollowUp {
  icon: "sprout" | "truck" | "coins" | "po" | "target";
  text: string;
  level: "urgent" | "important" | "ok";
  href: string;
}

const ICONS: Record<FollowUp["icon"], LucideIcon> = { sprout: Sprout, truck: Truck, coins: Coins, po: FileWarning, target: Target };
const BADGE = {
  urgent: ["เร่งด่วน", "bg-rose-50 text-rose-700"],
  important: ["สำคัญ", "bg-amber-50 text-amber-800"],
  ok: ["ตามแผน", "bg-emerald-50 text-emerald-800"],
} as const;

/** Step 25c — งานที่ต้องติดตาม (generated from real data, see lib/follow-ups.ts) */
export function FollowUps({ items }: { items: FollowUp[] }) {
  return (
    <Panel icon={ClipboardCheck} title="งานที่ต้องติดตาม">
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ไม่มีงานค้าง ทุกอย่างเป็นไปตามแผน</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((it, i) => {
            const Icon = ICONS[it.icon];
            const [label, cls] = BADGE[it.level];
            return (
              <li key={i}>
                <Link href={it.href} className="flex items-center gap-3 py-3 text-sm hover:bg-slate-50/70">
                  <Icon className="size-5 shrink-0 text-emerald-600" aria-hidden />
                  <span className="min-w-0 flex-1 text-slate-800">{it.text}</span>
                  <span className={clsx("shrink-0 rounded-full px-2.5 py-1 text-xs font-medium", cls)}>{label}</span>
                  <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
