import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Step 47 design tokens (Premium Corporate Green). */
export const C = {
  forest: "#064E3B",
  dark: "#123D32",
  emerald: "#16805B",
  light: "#DDF2E5",
  gold: "#D4AF37",
  bg: "#F4F7F6",
  text: "#172B36",
  sub: "#64748B",
  border: "#DCE5E1",
  costBar: "#8FA3B8",
  /** step 47b: brighter, soft greens for header + section bars */
  bright: "#1FA774",
  brightEnd: "#45C390",
  bannerFrom: "#0C7A55",
  bannerMid: "#17996A",
  bannerTo: "#3DBE8A",
  headFrom: "#13A06E",
  headTo: "#4CC795",
  /** true → section bars use dark text (mint style) */
  headLight: false,
  headText: "#0B5E43",
};

/** Category colours (validated categorical palette); colour follows the category name. */
const CAT_SLOTS = ["#16805B", "#5DBB8C", "#3B73B9", "#D4AF37", "#C0623A", "#8E6CC8"];
const CAT_FIXED: Record<string, number> = {
  ค่าแรงงาน: 0,
  ค่าน้ำมัน: 1,
  ค่าซ่อมเครื่องจักร: 2,
  ค่าขนส่ง: 3,
  ค่าหญ้า: 4,
  ค่าปุ๋ยและพันธุ์: 5,
};
export const OTHER_COLOR = "#A3AEB8";

export function categoryColors(names: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<number>();
  for (const name of names) {
    const fixed = CAT_FIXED[name];
    if (fixed !== undefined) {
      out.set(name, CAT_SLOTS[fixed]);
      used.add(fixed);
    }
  }
  for (const name of names) {
    if (out.has(name)) continue;
    if (name === "อื่นๆ") {
      out.set(name, OTHER_COLOR);
      continue;
    }
    const free = CAT_SLOTS.findIndex((_, i) => !used.has(i));
    if (free === -1) out.set(name, OTHER_COLOR);
    else {
      used.add(free);
      out.set(name, CAT_SLOTS[free]);
    }
  }
  return out;
}

export const NA = "N/A";

export const pct = (v: number | null, digits = 1) =>
  v === null || !Number.isFinite(v) ? NA : `${v.toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

/** Section card with the dark-green gradient header bar of the infographic. */
export function Section({
  title,
  icon: Icon,
  hint,
  right,
  children,
  report = false,
  className = "",
}: {
  title: string;
  icon: LucideIcon;
  hint?: string;
  right?: ReactNode;
  children: ReactNode;
  report?: boolean;
  className?: string;
}) {
  return (
    <section
      className={`report-card flex min-w-0 flex-col overflow-hidden rounded-[14px] border bg-white ${report ? "" : "shadow-[0_1px_2px_rgba(6,78,59,0.06),0_8px_24px_-12px_rgba(6,78,59,0.18)]"} ${className}`}
      style={{ borderColor: C.border }}
    >
      <header
        className={`flex items-center gap-2 ${C.headLight ? "" : "text-white"} ${report ? "px-3 py-1.5" : "flex-wrap px-4 py-2.5"}`}
        style={{ background: `linear-gradient(100deg, ${C.headFrom} 0%, ${C.headTo} 100%)`, color: C.headLight ? C.headText : undefined }}
      >
        <span
          className={`grid shrink-0 place-items-center rounded-lg ${C.headLight ? "" : "bg-white/20 ring-1 ring-white/30"} ${report ? "size-5" : "size-7"}`}
          style={C.headLight ? { background: C.bright, color: "white" } : undefined}
        >
          <Icon className={report ? "size-3.5" : "size-4"} style={{ color: C.headLight ? "white" : "#FFF3C4" }} aria-hidden />
        </span>
        <h2 className={`min-w-0 font-bold ${report ? "flex-1 truncate" : ""} tracking-tight ${report ? "text-[12.5px]" : "text-[15px]"}`}>
          {title}
          {hint && <span className={`ml-1.5 font-normal opacity-75 ${report ? "text-[10px]" : "text-xs"}`}>{hint}</span>}
        </h2>
        {right && <div className={`ml-auto shrink-0 ${report ? "" : "max-sm:w-full max-sm:[&>*]:justify-end"}`}>{right}</div>}
      </header>
      <div className={`flex-1 ${report ? "p-2.5" : "p-4"}`}>{children}</div>
    </section>
  );
}

/** Horizontal progress bar (true-to-value width, optional plan tick). */
export function Bar({
  value,
  tick,
  height = 10,
  color = C.emerald,
  label,
}: {
  value: number;
  tick?: number | null;
  height?: number;
  color?: string;
  label?: string;
}) {
  const w = Math.max(0, Math.min(100, value));
  return (
    <div className="relative w-full rounded-full bg-slate-200/80" style={{ height }} role="img" aria-label={label}>
      <div
        className="h-full rounded-full"
        style={{ width: `${w}%`, minWidth: w > 0 ? height : 0, background: `linear-gradient(90deg, ${color === C.emerald ? C.bright : color}, ${color === C.emerald ? C.brightEnd : color})` }}
      />
      {tick != null && tick > 0 && (
        <span
          className="absolute -top-1 w-0.5 rounded bg-slate-700"
          style={{ left: `calc(${Math.min(100, tick)}% - 1px)`, height: height + 8 }}
          title={`แผนถึงวันนี้ ${tick.toFixed(1)}%`}
        />
      )}
    </div>
  );
}
