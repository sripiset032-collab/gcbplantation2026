import { ShieldCheck, TriangleAlert } from "lucide-react";
import type { ExecData } from "@/lib/executive";
import { bangkokStamp, thaiDate } from "@/lib/executive";
import { ActivityProgress } from "@/components/executive/activity-progress";
import { CostDonut } from "@/components/executive/cost-donut";
import { KpiCards } from "@/components/executive/kpi-cards";
import { ProductChart } from "@/components/executive/product-chart";
import { SiteTable } from "@/components/executive/site-table";
import { TargetProgress } from "@/components/executive/target-progress";
import { TrendChart } from "@/components/executive/trend-chart";
import { C } from "@/components/executive/ui";

/** The six sections in the fixed order of the brief (shared by dashboard and report). */
export function ExecBoard({ data, report = false, expensesHref }: { data: ExecData; report?: boolean; expensesHref?: string }) {
  const grid = report ? "grid grid-cols-2 gap-2" : "grid gap-4 lg:grid-cols-2";
  return (
    <>
      <KpiCards data={data} report={report} />
      <div className={grid}>
        <TargetProgress data={data} report={report} />
        <CostDonut data={data} report={report} expensesHref={expensesHref} />
      </div>
      <div className={grid}>
        <TrendChart months={data.trend} showProfit={data.showProfit} report={report} />
        <ActivityProgress data={data} report={report} />
      </div>
      <div className={grid}>
        <ProductChart rows={data.products} label={data.target.label} report={report} />
        <SiteTable data={data} report={report} />
      </div>
    </>
  );
}

/** Small "data checked" chip with the list of checks (never a big banner). */
export function ValidationChip({ data, align = "right" }: { data: ExecData; align?: "left" | "right" }) {
  const failed = data.checks.filter((c) => !c.ok);
  return (
    <details className="no-print group relative inline-block text-xs">
      <summary
        className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ring-1"
        style={failed.length ? { background: "#FFF6E5", color: "#8A5300", boxShadow: "none", borderColor: "#F5D28A" } : { background: C.light, color: C.forest }}
      >
        {failed.length ? <TriangleAlert className="size-3.5" aria-hidden /> : <ShieldCheck className="size-3.5" aria-hidden />}
        ตรวจความถูกต้องข้อมูล {data.checks.length - failed.length}/{data.checks.length} ผ่าน
      </summary>
      <div
        className={`absolute z-20 mt-2 w-[min(92vw,420px)] rounded-xl border bg-white p-3 shadow-xl ${align === "right" ? "right-0" : "left-0"}`}
        style={{ borderColor: C.border }}
      >
        <p className="mb-2 font-bold" style={{ color: C.text }}>
          ผลตรวจข้อมูล ({thaiDate(data.period.from, true)} – {thaiDate(data.period.to, true)})
        </p>
        <ul className="space-y-1">
          {data.checks.map((c) => (
            <li key={c.label} className="flex items-start gap-2">
              <span className={`mt-0.5 size-2 shrink-0 rounded-full ${c.ok ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
              <span className="flex-1" style={{ color: C.text }}>
                {c.label}
                <span className="block tabular-nums" style={{ color: C.sub }}>
                  {c.detail}
                </span>
              </span>
              <b className={c.ok ? "text-emerald-700" : "text-amber-700"}>{c.ok ? "ผ่าน" : "ไม่ตรง"}</b>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px]" style={{ color: C.sub }}>
          ระบบไม่ได้แก้ตัวเลขต้นทางให้อัตโนมัติ ถ้ามีรายการ &quot;ไม่ตรง&quot; ให้ตรวจที่หน้าส่งมอบ/ค่าใช้จ่าย · สร้างเมื่อ {bangkokStamp(data.generatedAt)}
        </p>
      </div>
    </details>
  );
}
