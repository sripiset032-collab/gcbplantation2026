import type { ReactNode } from "react";
import { CalendarDays, Clock, Leaf, MapPin } from "lucide-react";
import type { ExecData } from "@/lib/executive";
import { bangkokStamp, thaiDate } from "@/lib/executive";
import { C } from "@/components/executive/ui";

/** Dark-green header with the panoramic field photo on the right (compact). */
export function ExecHeader({ data, report = false, subtitle, children }: { data: ExecData; report?: boolean; subtitle: string; children?: ReactNode }) {
  return (
    <section
      className={`relative text-white ${report ? "overflow-hidden rounded-[12px]" : "z-20 rounded-[16px] shadow-[0_10px_30px_-14px_rgba(6,78,59,0.55)]"}`}
      style={{ background: `linear-gradient(105deg, ${C.bannerFrom} 0%, ${C.bannerMid} 45%, ${C.bannerTo} 100%)` }}
    >
      <div className={`pointer-events-none absolute inset-0 overflow-hidden ${report ? "rounded-[12px]" : "rounded-[16px]"}`} aria-hidden>
      <div
        className="absolute inset-y-0 right-0 w-[62%] bg-cover bg-center"
        style={{
          backgroundImage: "url(/dashboard/banner-field.webp)",
          maskImage: "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.55) 28%, #000 60%)",
          WebkitMaskImage: "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.55) 28%, #000 60%)",
        }}
        aria-hidden
      />
      <div className="absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(255,255,255,0.10),transparent_55%)]" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${C.gold}, #F3D77A 40%, transparent)` }} aria-hidden />
      </div>
      <div className={`relative ${report ? "px-4 py-1.5" : "px-4 py-3.5 sm:px-6"}`}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="flex items-center gap-2.5">
            <span className={`grid place-items-center rounded-xl bg-white/15 ring-1 ring-white/30 ${report ? "size-8" : "size-11"}`}>
              <Leaf className={report ? "size-5" : "size-6"} style={{ color: "#B8F0CF" }} aria-hidden />
            </span>
            <div className="leading-none">
              <p className={`font-extrabold tracking-[0.06em] ${report ? "text-[17px]" : "text-xl"}`}>GCB</p>
              <p className={`font-bold tracking-[0.16em] text-white/90 ${report ? "text-[10px]" : "text-[11px]"}`}>PLANTATION</p>
            </div>
          </div>
          <span className={`hidden w-px self-stretch bg-white/30 sm:block`} aria-hidden />
          <div className="min-w-0">
            <h1 className={`font-extrabold leading-tight ${report ? "text-[15px]" : "text-lg sm:text-[22px]"}`}>รายงานผลการดำเนินงานโครงการ Plantation</h1>
            <p className={`font-medium text-white/85 ${report ? "text-[11px]" : "text-sm"}`}>{subtitle}</p>
          </div>
          <div className={`ml-auto flex flex-wrap items-center gap-1.5 ${report ? "text-[10px]" : "text-xs"}`}>
            <Chip icon={<CalendarDays className="size-3.5" aria-hidden />}>
              ข้อมูล ณ {thaiDate(data.period.date)} · {data.period.modeLabel}
              {data.period.mode !== "day" && !report && <span className="opacity-75"> ({data.period.label})</span>}
            </Chip>
            <Chip icon={<MapPin className="size-3.5" aria-hidden />}>{data.plantName}</Chip>
            <Chip icon={<Clock className="size-3.5" aria-hidden />}>
              อัปเดตล่าสุด {data.lastUpdated ? bangkokStamp(data.lastUpdated) : "—"}
            </Chip>
          </div>
        </div>
        {children && <div className="mt-3 border-t border-white/15 pt-3">{children}</div>}
      </div>
    </section>
  );
}

function Chip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 font-semibold shadow-sm" style={{ color: C.dark }}>
      <span style={{ color: C.emerald }}>{icon}</span>
      {children}
    </span>
  );
}
