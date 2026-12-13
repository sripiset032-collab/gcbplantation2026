import clsx from "clsx";
import { Axe, CircleCheck, Clock, Droplets, FlaskConical, Leaf, ListTodo, Ruler, Scissors, Shovel, Sprout, TreePine, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ScheduledTask, TaskKind } from "@/lib/crop-tasks";
import { daysBetween, formatThaiShortDate } from "@/lib/format";

export const KIND_STYLE: Record<TaskKind, { icon: LucideIcon; tile: string }> = {
  water: { icon: Droplets, tile: "bg-sky-100 text-sky-700" },
  germination: { icon: Sprout, tile: "bg-teal-100 text-teal-700" },
  replant: { icon: Shovel, tile: "bg-teal-100 text-teal-700" },
  weed: { icon: Leaf, tile: "bg-amber-100 text-amber-800" },
  fertilizer: { icon: FlaskConical, tile: "bg-violet-100 text-violet-700" },
  harvest_check: { icon: Ruler, tile: "bg-orange-100 text-orange-700" },
  stump: { icon: Axe, tile: "bg-yellow-100 text-yellow-800" },
  cut: { icon: Scissors, tile: "bg-orange-100 text-orange-700" },
  planting: { icon: TreePine, tile: "bg-green-100 text-green-800" },
  other: { icon: ListTodo, tile: "bg-slate-100 text-slate-700" },
};

export function KindIcon({ kind, className }: { kind: TaskKind; className?: string }) {
  const { icon: Icon, tile } = KIND_STYLE[kind] ?? KIND_STYLE.other;
  return (
    <span className={clsx("grid size-10 shrink-0 place-items-center rounded-xl", tile, className)}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

/** "4–8 ธ.ค. 69" style window label (or a single date when there is no slack). */
export function windowLabel(t: Pick<ScheduledTask, "windowStart" | "windowEnd">): string {
  if (t.windowStart === t.windowEnd) return formatThaiShortDate(t.windowStart);
  return `${formatThaiShortDate(t.windowStart)} – ${formatThaiShortDate(t.windowEnd)}`;
}

export function TaskStatusBadge({ task, today }: { task: ScheduledTask; today: string }) {
  let text: string;
  let tone: "done" | "late" | "due" | "soon";
  if (task.status === "done") {
    text = "บันทึกแล้ว";
    tone = "done";
  } else if (task.status === "overdue") {
    text = `เลยกำหนด ${daysBetween(task.windowEnd, today)} วัน`;
    tone = "late";
  } else if (task.status === "due") {
    const left = daysBetween(today, task.windowEnd);
    text = left === 0 ? "ทำได้ถึงวันนี้" : task.daysToDue === 0 ? "ครบกำหนดวันนี้" : `ทำได้อีก ${left} วัน`;
    tone = "due";
  } else {
    text = `อีก ${daysBetween(today, task.windowStart)} วัน`;
    tone = "soon";
  }
  const Icon = tone === "done" ? CircleCheck : tone === "late" ? TriangleAlert : Clock;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        tone === "done" && "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
        tone === "late" && "bg-rose-50 text-rose-700 ring-rose-600/20",
        tone === "due" && "bg-amber-50 text-amber-800 ring-amber-600/25",
        tone === "soon" && "bg-sky-50 text-sky-800 ring-sky-600/20",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {text}
    </span>
  );
}
