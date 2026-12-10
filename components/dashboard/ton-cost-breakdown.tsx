import { Info } from "lucide-react";
import { sinceDate } from "@/lib/cut-cost";
import { formatBahtExact, formatThaiShortDate } from "@/lib/format";
import { cutterNames, isTractor, loadFuelMachines, parseAllocation } from "@/lib/fuel";
import { createClient } from "@/lib/supabase/server";

/** หมวดค่าขนส่งรถ 18 ล้อ ไปหาลูกค้า */
const TRUCK_CATEGORY = "ค่าขนส่ง";
const DAYS_SHOWN = 14;

const tonFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const perTon = (cost: number, tons: number) => (tons > 0 ? cost / tons : null);

interface Day {
  date: string;
  tons: number;
  cut: number;
  tractor: number;
  truck: number;
  /** แทรคเตอร์แยกตามหมายเหตุ (ใช้ทำอะไร) */
  tractorNotes: Map<string, number>;
}

/**
 * ต้นทุนต่อตัน ตามวันที่ส่งลูกค้า (ขั้นที่ 20c)
 * แต่ละวัน: ค่าใช้จ่ายของวันนั้น ÷ น้ำหนักสุทธิที่ส่งลูกค้าทั้งวัน
 */
export async function TonCostBreakdown({ plantId }: { plantId: string | null }) {
  const supabase = await createClient();
  const since = sinceDate();
  let expQ = supabase.from("expenses").select("*").gte("expense_date", since).limit(20000);
  let delQ = supabase.from("deliveries").select("delivery_date, net_weight_tons").gte("delivery_date", since).limit(20000);
  if (plantId) {
    expQ = expQ.eq("plant_id", plantId);
    delQ = delQ.eq("plant_id", plantId);
  }
  const [machines, expRes, delRes] = await Promise.all([loadFuelMachines(supabase), expQ, delQ]);
  const cutters = cutterNames(machines);

  const days = new Map<string, Day>();
  const dayOf = (date: string) => {
    const k = date.slice(0, 10);
    let d = days.get(k);
    if (!d) days.set(k, (d = { date: k, tons: 0, cut: 0, tractor: 0, truck: 0, tractorNotes: new Map() }));
    return d;
  };
  for (const r of (delRes.data ?? []) as { delivery_date: string; net_weight_tons: number | string }[]) {
    dayOf(r.delivery_date).tons += Number(r.net_weight_tons) || 0;
  }
  for (const e of (expRes.data ?? []) as { expense_date: string; category: string; amount: number | string; fuel_allocation?: unknown }[]) {
    const d = dayOf(e.expense_date);
    if (e.category === TRUCK_CATEGORY) d.truck += Number(e.amount) || 0;
    for (const a of parseAllocation(e.fuel_allocation)) {
      if (cutters.includes(a.machine)) d.cut += a.amount;
      else if (isTractor(a.machine)) {
        d.tractor += a.amount;
        const note = a.note || "ไม่ระบุหมายเหตุ";
        d.tractorNotes.set(note, (d.tractorNotes.get(note) ?? 0) + a.amount);
      }
    }
  }

  const all = [...days.values()].filter((d) => d.tons > 0 || d.cut > 0 || d.tractor > 0 || d.truck > 0);
  const withTons = all.filter((d) => d.tons > 0);
  const tot = withTons.reduce(
    (a, d) => ({ tons: a.tons + d.tons, cut: a.cut + d.cut, tractor: a.tractor + d.tractor, truck: a.truck + d.truck }),
    { tons: 0, cut: 0, tractor: 0, truck: 0 },
  );
  // แทรคเตอร์รวมแยกตามหมายเหตุ (เฉพาะวันที่มีการส่ง)
  const tractorByNote = new Map<string, number>();
  for (const d of withTons) for (const [k, v] of d.tractorNotes) tractorByNote.set(k, (tractorByNote.get(k) ?? 0) + v);
  const unmatched = all.filter((d) => d.tons === 0).reduce((a, d) => a + d.cut + d.tractor + d.truck, 0);
  const shown = all
    .filter((d) => d.cut > 0 || d.tractor > 0 || d.truck > 0)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, DAYS_SHOWN);

  if (all.length === 0) return <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีข้อมูลการส่งหรือค่าใช้จ่าย</p>;

  const tiles: { label: string; cost: number; color: string; tractor?: boolean }[] = [
    { label: "ค่าตัด (น้ำมันรถตัด)", cost: tot.cut, color: "bg-amber-50 text-amber-900" },
    { label: "ค่าแทรคเตอร์", cost: tot.tractor, color: "bg-sky-50 text-sky-900", tractor: true },
    { label: "ค่าขนส่งรถ 18 ล้อ ไปหาลูกค้า", cost: tot.truck, color: "bg-violet-50 text-violet-900" },
    { label: "รวม 3 รายการ", cost: tot.cut + tot.tractor + tot.truck, color: "bg-slate-900 text-white" },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => {
          const v = perTon(t.cost, tot.tons);
          return (
            <div key={t.label} className={`rounded-xl px-4 py-3 ${t.color}`}>
              <dt className="text-xs opacity-80">{t.label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{v === null ? "–" : `${formatBahtExact(v)}/ตัน`}</dd>
              <dd className="text-xs tabular-nums opacity-70">
                {formatBahtExact(t.cost)} ÷ {tonFmt.format(tot.tons)} ตัน
              </dd>
              {t.tractor && tractorByNote.size > 0 && (
                <dd className="mt-1.5 space-y-0.5 border-t border-sky-200 pt-1.5 text-xs">
                  {[...tractorByNote].map(([note, cost]) => (
                    <p key={note} className="flex justify-between gap-2">
                      <span className="truncate">{note}</span>
                      <span className="shrink-0 tabular-nums">{formatBahtExact(cost / tot.tons)}/ตัน</span>
                    </p>
                  ))}
                </dd>
              )}
            </div>
          );
        })}
      </dl>

      {shown.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <caption className="pb-2 text-left text-xs text-slate-500">รายวัน (ล่าสุด {shown.length} วันที่มีค่าใช้จ่าย)</caption>
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th scope="col" className="py-2 text-left font-medium">วันที่</th>
                <th scope="col" className="py-2 text-right font-medium">ตันที่ส่ง</th>
                <th scope="col" className="py-2 text-right font-medium">ค่าตัด/ตัน</th>
                <th scope="col" className="py-2 text-right font-medium">แทรคเตอร์/ตัน (ใช้ทำอะไร)</th>
                <th scope="col" className="py-2 text-right font-medium">18 ล้อ/ตัน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {shown.map((d) => (
                <tr key={d.date}>
                  <td className="py-2 text-slate-700">{formatThaiShortDate(d.date)}</td>
                  <td className="py-2 text-right text-slate-700">{d.tons > 0 ? tonFmt.format(d.tons) : <span className="text-rose-600">ไม่มีการส่ง</span>}</td>
                  {[d.cut, d.tractor, d.truck].map((c, i) => (
                    <td key={i} className="py-2 text-right text-slate-900" title={c > 0 ? `${formatBahtExact(c)}` : undefined}>
                      {c > 0 ? (d.tons > 0 ? formatBahtExact(c / d.tons) : formatBahtExact(c)) : "–"}
                      {i === 1 && d.tractorNotes.size > 0 && (
                        <span className="block text-[11px] text-slate-500">{[...d.tractorNotes.keys()].join(", ")}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
        <Info className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
        <div>
          <p className="font-medium text-slate-700">หมายเหตุ: วิธีคิด บาท/ตัน</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>ทุกรายการหารด้วย <strong>น้ำหนักสุทธิที่ส่งลูกค้าทั้งวัน (ตามใบชั่ง)</strong> ของวันเดียวกับวันที่ในบิล เช่น บิลน้ำมันวันที่ 5 หารด้วยตันที่ส่งทั้งหมดของวันที่ 5</li>
            <li>ค่าตัด = ยอดน้ำมันที่แบ่งให้เครื่องที่ตั้งเป็น “รถตัด” (หน้าตั้งค่า) · คิดเหมือนกันไม่ว่าตัดโดยกลุ่มวิสาหกิจหรือ SCG</li>
            <li>ค่าแทรคเตอร์ = ยอดน้ำมันที่แบ่งให้เครื่องที่ชื่อมีคำว่า “แทรคเตอร์” แยกตามหมายเหตุที่ใส่ตอนบันทึกค่าน้ำมัน เช่น “ทอยหญ้าขึ้นรถสิบล้อ” หรือ “ขนส่งไปหาลูกค้า”</li>
            <li>ค่าขนส่งรถ 18 ล้อ = ค่าใช้จ่ายหมวด “ค่าขนส่ง”</li>
            <li>ตัวเลขด้านบนเป็นค่าเฉลี่ย = ค่าใช้จ่ายรวม ÷ ตันรวม ของวันที่มีการส่ง ({withTons.length} วัน ในรอบ 400 วันล่าสุด){plantId ? " ของ Plant ที่เลือก" : " ทุก Plant"}</li>
            {unmatched > 0 && (
              <li className="text-rose-700">
                มีค่าใช้จ่าย {formatBahtExact(unmatched)} ในวันที่ไม่มีการส่งลูกค้า จึงยังไม่ถูกนำมาคิด (ตรวจว่าวันที่ในบิลตรงกับวันที่ส่งหรือไม่)
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
