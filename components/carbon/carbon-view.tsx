import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, Leaf } from "lucide-react";
import { PlotLink } from "@/components/plots/plot-link";
import { FACTORS, PERIODS, type CarbonData, type CarbonPlot, type PeriodKey } from "@/lib/carbon";
import { formatBaht, formatThaiShortDate } from "@/lib/format";

const n0 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
const n1 = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

const TOP = 10;
const NOT_COUNTED = [
  ["รถขนส่งรับจ้าง", "ต้องมีระยะทางไปหาลูกค้า"],
  ["สารเคมีกำจัดวัชพืช", "ต้องมีชนิดและปริมาณที่ใช้"],
  ["ไฟฟ้าสูบน้ำ", "ต้องมีหน่วยไฟ ถ้ามีปั๊มไฟฟ้า"],
  ["ท่อนพันธุ์", "ต้องมีน้ำหนักที่ใช้ปลูก"],
];

const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const linkCls = "font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-900";

function Bar({ share, className }: { share: number; className?: string }) {
  return <div className={clsx("rounded-r bg-[#00845f]", className)} style={{ width: `${Math.max(0, Math.min(100, share * 100))}%` }} aria-hidden />;
}

function PlotTable({ plots, max, showPlant }: { plots: CarbonPlot[]; max: number; showPlant: boolean }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="text-right text-xs text-slate-500">
          <th className="py-2 pr-2 text-left font-semibold">แปลง</th>
          <th className="hidden px-2 py-2 font-semibold sm:table-cell">ไร่</th>
          <th className="px-2 py-2 font-semibold">ตัน</th>
          <th className="hidden px-2 py-2 font-semibold sm:table-cell">รวม (กก.CO₂e)</th>
          <th className="px-2 py-2 font-semibold">ต่อไร่</th>
          <th className="px-2 py-2 font-semibold">ต่อตัน</th>
          <th className="hidden w-[28%] sm:table-cell" aria-hidden />
        </tr>
      </thead>
      <tbody>
        {plots.map((p) => (
          <tr key={p.id} className="border-t border-slate-100 text-right">
            <td className="py-2 pr-2 text-left font-semibold">
              <PlotLink id={p.id} name={p.name} />
              {showPlant && <span className="block text-xs font-normal text-slate-500">{p.plantName}</span>}
            </td>
            <td className="hidden px-2 py-2 sm:table-cell">{n2.format(p.areaRai)}</td>
            <td className="px-2 py-2">{p.tons > 0 ? n2.format(p.tons) : "–"}</td>
            <td className="hidden px-2 py-2 sm:table-cell">{n0.format(p.kg)}</td>
            <td className="px-2 py-2">{p.perRai === null ? "–" : n0.format(p.perRai)}</td>
            <td className="px-2 py-2 font-bold">{p.perTon === null ? "–" : n1.format(p.perTon)}</td>
            <td className="hidden py-2 pl-2 sm:table-cell">{p.perTon !== null && max > 0 && <Bar share={p.perTon / max} className="h-2.5" />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CarbonView({ data, period, periodLabel, plantCode, scopeName }: { data: CarbonData; period: PeriodKey; periodLabel: string; plantCode: string | null; scopeName: string }) {
  const r = data.result;
  const plantQ = plantCode ? `&plant=${encodeURIComponent(plantCode)}` : "";
  const plantOnly = plantCode ? `?plant=${encodeURIComponent(plantCode)}` : "";
  const maxSource = Math.max(...r.sources.map((s) => s.kg), 0);
  const fertShare = r.totalKg > 0 ? r.sources.filter((s) => s.key === "soil" || s.key === "make").reduce((a, s) => a + s.kg, 0) / r.totalKg : 0;
  const cut = r.plots.filter((p) => p.perTon !== null);
  const uncut = r.plots.filter((p) => p.perTon === null);
  const maxPlot = cut[0]?.perTon ?? 0;
  const showPlant = plantCode === null;
  const noFertilizer = r.fertilizerKg === 0 && r.fertilizerGaps.length === 0;
  const problems = data.fuelNoLiters.count > 0 || r.fertilizerGaps.length > 0 || noFertilizer || data.adjustmentTons > 0;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Leaf className="size-6 text-emerald-700" aria-hidden />
            คาร์บอนจากกิจกรรม
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {scopeName} · {periodLabel} · นับตั้งแต่เตรียมดินจนส่งถึงหน้าโรงงาน · ใช้ภายใน
          </p>
        </div>
        <nav aria-label="ช่วงเวลา" className="flex rounded-xl border border-slate-200 bg-white p-1 text-sm shadow-sm">
          {PERIODS.map((x) => (
            <Link
              key={x.key}
              href={`/carbon?p=${x.key}${plantQ}`}
              aria-current={x.key === period ? "page" : undefined}
              className={clsx("rounded-lg px-3 py-1.5 font-medium", x.key === period ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100")}
            >
              {x.label}
            </Link>
          ))}
        </nav>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-[1.35fr_1fr_1fr_1fr]">
        <div className="col-span-2 rounded-2xl bg-[#085A40] p-5 text-white shadow-sm lg:col-span-1">
          <p>ต่อหญ้า 1 ตัน</p>
          <p>
            <span className="text-4xl font-bold">{r.perTon === null ? "–" : n1.format(r.perTon)}</span> กก.CO₂e
          </p>
          <p className="text-sm text-emerald-100">{r.perTon === null ? "ยังไม่มีหญ้าที่ตัดในช่วงนี้" : "ยังไม่รวมรายการที่ขาดข้อมูล"}</p>
        </div>
        <div className={card}>
          <p className="text-sm text-slate-500">ปล่อยรวม</p>
          <p>
            <span className="text-2xl font-bold">{n1.format(r.totalKg / 1000)}</span> ตัน CO₂e
          </p>
        </div>
        <div className={card}>
          <p className="text-sm text-slate-500">ต่อไร่</p>
          <p>
            <span className="text-2xl font-bold">{r.perRai === null ? "–" : n0.format(r.perRai)}</span> กก.CO₂e
          </p>
        </div>
        <div className={clsx(card, "col-span-2 lg:col-span-1")}>
          <p className="text-sm text-slate-500">หญ้าที่ตัด</p>
          <p>
            <span className="text-2xl font-bold">{n0.format(r.tons)}</span> ตัน
          </p>
          <p className="text-sm text-slate-500">
            {n1.format(r.rai)} ไร่ · {r.plotCount} แปลงที่มีงาน
          </p>
        </div>
      </section>

      {problems && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            ข้อมูลที่ควรเติม ตอนนี้ตัวเลขอาจต่ำกว่าจริง
          </h2>
          <ul className="mt-2 space-y-2">
            {noFertilizer && (
              <li>
                ช่วงนี้ยังไม่มีบันทึกการใส่ปุ๋ย
                {data.fertilizerBaht > 0 && ` แต่มีบิลหมวดปุ๋ยและพันธุ์ ${formatBaht(data.fertilizerBaht)}`} ·{" "}
                <Link className={linkCls} href={`/activities${plantOnly}`}>
                  ไปบันทึกกิจกรรม
                </Link>
              </li>
            )}
            {r.fertilizerGaps.length > 0 && (
              <li>
                ใส่ปุ๋ย {r.fertilizerGaps.length} รายการยังไม่ได้นับ เพราะไม่มีกิโลหรือสูตรปุ๋ย
                <ul className="mt-1 space-y-1">
                  {r.fertilizerGaps.slice(0, 8).map((g) => (
                    <li key={g.key}>
                      {formatThaiShortDate(g.date)} · {g.taskName} · {g.plots.slice(0, 3).join(", ")}
                      {g.plots.length > 3 && ` และอีก ${g.plots.length - 3} แปลง`} · {g.kg === null ? "ไม่มีกิโล" : `${n0.format(g.kg)} กก. ไม่มีสูตร`} ·{" "}
                      <Link className={linkCls} href={g.fromCalendar ? `/tasks${plantOnly}` : `/activities?edit=${g.key}`}>
                        เติมข้อมูล
                      </Link>
                    </li>
                  ))}
                  {r.fertilizerGaps.length > 8 && <li>และอีก {r.fertilizerGaps.length - 8} รายการ</li>}
                </ul>
              </li>
            )}
            {data.fuelNoLiters.count > 0 && (
              <li>
                บิลน้ำมัน {data.fuelNoLiters.count} ใบ ({formatBaht(data.fuelNoLiters.baht)}) ไม่มีราคาต่อลิตร จึงคิดเป็นลิตรไม่ได้ ·{" "}
                <Link className={linkCls} href={`/expenses${plantOnly}`}>
                  ไปแก้บิล
                </Link>
              </li>
            )}
            {data.adjustmentTons > 0 && <li>ไม่รวมหญ้า {n1.format(data.adjustmentTons)} ตันจากรายการปรับยอดรายเดือน เพราะไม่มีข้อมูลน้ำมันและปุ๋ยคู่กัน</li>}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className={card}>
          <h2 className="font-semibold text-slate-900">คาร์บอนมาจากไหน</h2>
          <p className="text-sm text-slate-500">กก.CO₂e{r.totalKg > 0 && ` · ปุ๋ยรวมกันเป็น ${n0.format(fertShare * 100)}% ของที่นับได้`}</p>
          {r.totalKg > 0 ? (
            <ul className="mt-3 space-y-3">
              {r.sources.map((s) => (
                <li key={s.key}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span>
                      {s.label}{" "}
                      <span className="block text-xs text-slate-500 sm:ml-1 sm:inline">
                        {n0.format(s.amount)} {s.unit}
                      </span>
                    </span>
                    <b className="tabular-nums">{n0.format(s.kg)}</b>
                  </div>
                  <Bar share={maxSource > 0 ? s.kg / maxSource : 0} className="mt-1 h-3.5" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีข้อมูลน้ำมันหรือปุ๋ยในช่วงนี้</p>
          )}
        </section>
        <section className={card}>
          <h2 className="font-semibold text-slate-900">ยังไม่ได้นับ</h2>
          <p className="text-sm text-slate-500">แอปยังไม่มีช่องเก็บข้อมูลเหล่านี้</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {NOT_COUNTED.map(([name, need]) => (
              <li key={name} className="py-2.5">
                <p className="font-semibold">{name}</p>
                <p className="text-sm text-slate-500">{need}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">แปลงที่ปล่อยต่อตันสูงสุด</h2>
        <p className="text-sm text-slate-500">น้ำมันที่ไม่ได้ระบุแปลง แบ่งให้ตามตันที่ตัด หรือตามไร่ที่ทำงานและให้น้ำ</p>
        {cut.length > 0 ? (
          <>
            <PlotTable plots={cut.slice(0, TOP)} max={maxPlot} showPlant={showPlant} />
            {cut.length > TOP && (
              <details className="mt-2">
                <summary className={clsx("cursor-pointer py-1 text-sm", linkCls)}>ดูแปลงที่เหลือ {cut.length - TOP} แปลง</summary>
                <PlotTable plots={cut.slice(TOP)} max={maxPlot} showPlant={showPlant} />
              </details>
            )}
          </>
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีแปลงที่ตัดในช่วงนี้</p>
        )}
        {uncut.length > 0 && (
          <details className="mt-2">
            <summary className={clsx("cursor-pointer py-1 text-sm", linkCls)}>มีงานแต่ยังไม่ได้ตัดในช่วงนี้ {uncut.length} แปลง</summary>
            <PlotTable plots={uncut} max={0} showPlant={showPlant} />
          </details>
        )}
        {r.unplacedKg >= 0.5 && <p className="mt-2 text-sm text-slate-500">อีก {n0.format(r.unplacedKg)} กก.CO₂e ระบุแปลงไม่ได้ แต่รวมอยู่ในยอดรวมแล้ว</p>}
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">ค่าอ้างอิงที่ใช้คำนวณ</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {FACTORS.map((f) => (
            <li key={f.name} className="grid gap-x-4 py-2 sm:grid-cols-[1.3fr_1.4fr_1.3fr]">
              <span>{f.name}</span>
              <span>
                <b className="tabular-nums">{f.value}</b> {f.unit}
              </span>
              <a href={f.url} target="_blank" rel="noreferrer" className={linkCls}>
                {f.source}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-500">
          ก๊าซจากดินรวมส่วนที่ระเหยและชะล้างตาม IPCC 2019 แล้ว · แปลงก๊าซ N₂O เป็น CO₂e ด้วยค่า 265 · ดีเซลหนัก 0.84 และเบนซิน 0.74 กก./ลิตร (ค่าประมาณ) · น้ำมันจากแกลลอนนับเป็นดีเซล
          {r.estimatedFormula && " · ปุ๋ยสูตรผสมอื่นประมาณการผลิตเทียบจาก 15-15-15"}
        </p>
      </section>
    </div>
  );
}
