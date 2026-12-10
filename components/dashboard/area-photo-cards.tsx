import Link from "next/link";
import { ArrowRight, Grid3x3, MapPin, Sprout, Truck } from "lucide-react";
import type { PlantCardData } from "@/lib/dashboard";
import { formatNumber, formatPercent, formatTonNumber } from "@/lib/format";
import { Panel } from "@/components/dashboard/overview-charts";

const PHOTOS = ["/dashboard/field-1.webp", "/dashboard/field-2.webp", "/dashboard/field-3.webp"];

/** Step 25c — สรุปพื้นที่ปลูก: card per Plant with a field photo. Click → area detail. */
export function AreaPhotoCards({ plants }: { plants: PlantCardData[] }) {
  return (
    <Panel icon={Sprout} title="สรุปพื้นที่ปลูก" action={<span className="text-xs text-slate-500">คลิกเพื่อดูรายแปลง</span>}>
      <div className={plants.length > 2 ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-4 sm:grid-cols-2"}>
        {plants.map((p, i) => (
          <Link
            key={p.plantId}
            href={`/dashboard/area/${encodeURIComponent(p.code)}`}
            className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
          >
            <div className="relative h-28 bg-cover bg-center" style={{ backgroundImage: `url(${PHOTOS[i % PHOTOS.length]})` }}>
              <div className="absolute inset-0 bg-gradient-to-b from-white/85 via-white/10 to-transparent" />
              <p className="absolute left-3 top-2.5 flex items-center gap-1.5 text-lg font-bold text-slate-900">
                <MapPin className="size-5 text-emerald-700" aria-hidden /> {p.name}
              </p>
              <span className="absolute bottom-2 right-2 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold tabular-nums text-emerald-800 shadow-sm">
                คืบหน้า {formatPercent(p.overallPercent)}
              </span>
            </div>
            <div className="h-1.5 bg-slate-100">
              <div className="h-full bg-gradient-to-r from-emerald-400 to-[#1f5a2e]" style={{ width: `${Math.min(100, p.overallPercent)}%` }} />
            </div>
            <dl className="space-y-1.5 px-3 py-3 text-sm">
              <div className="flex items-center gap-2">
                <Grid3x3 className="size-4 text-emerald-600" aria-hidden />
                <dt className="flex-1 text-slate-600">พื้นที่ปลูก</dt>
                <dd className="font-bold tabular-nums text-slate-900">{formatNumber(p.areaRai)} ไร่</dd>
              </div>
              <div className="flex items-center gap-2">
                <Sprout className="size-4 text-emerald-600" aria-hidden />
                <dt className="flex-1 text-slate-600">แปลงย่อย</dt>
                <dd className="font-bold tabular-nums text-slate-900">{p.subPlotCount} แปลง</dd>
              </div>
              <div className="flex items-center gap-2">
                <Truck className="size-4 text-emerald-600" aria-hidden />
                <dt className="flex-1 text-slate-600">ส่งมอบแล้ว</dt>
                <dd className="font-bold tabular-nums text-slate-900">{formatTonNumber(p.deliveredTons)} ตัน</dd>
              </div>
            </dl>
            <p className="flex items-center justify-end gap-1 border-t border-slate-100 px-3 py-2 text-xs font-medium text-emerald-700 group-hover:underline">
              ดูรายละเอียดรายแปลง <ArrowRight className="size-3.5" aria-hidden />
            </p>
          </Link>
        ))}
      </div>
    </Panel>
  );
}
