import Link from "next/link";
import { PRODUCTS } from "@/lib/constants";
import { formatBaht, formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const tons = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const BAR: Record<string, string> = { หญ้าสดสับ: "bg-lime-500", หญ้าแห้ง: "bg-amber-500", หญ้าหมัก: "bg-teal-600" };

/** Tons and revenue delivered per product (หญ้าสดสับ / หญ้าแห้ง / หญ้าหมัก). */
export async function ProductBreakdown({ plantId, plantCode = null }: { plantId: string | null; plantCode?: string | null }) {
  const supabase = await createClient();
  // Only the three columns this card needs (not every column of every delivery).
  let query = supabase.from("deliveries").select("product, net_weight_tons, total_amount").limit(20000);
  if (plantId) query = query.eq("plant_id", plantId);
  const { data } = await query;
  const rows = (data ?? []) as { product?: string | null; net_weight_tons: number | string; total_amount: number | string }[];

  const stats = PRODUCTS.map((p) => {
    const items = rows.filter((r) => (r.product ?? "หญ้าสดสับ") === p);
    return {
      product: p,
      trips: items.length,
      tons: items.reduce((a, r) => a + Number(r.net_weight_tons || 0), 0),
      revenue: items.reduce((a, r) => a + Number(r.total_amount || 0), 0),
    };
  });
  const totalTons = stats.reduce((a, s) => a + s.tons, 0);

  if (rows.length === 0) return <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีการส่งมอบ</p>;

  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {stats.map((s) => {
        const share = totalTons > 0 ? (s.tons / totalTons) * 100 : 0;
        return (
          <li key={s.product}>
            <Link
              href={`/deliveries?product=${encodeURIComponent(s.product)}${plantCode ? `&plant=${encodeURIComponent(plantCode)}` : ""}`}
              className="block rounded-xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:shadow-sm"
            >
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-medium text-slate-800">{s.product}</p>
              <p className="text-xs text-slate-500">{formatNumber(s.trips)} เที่ยว</p>
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
              {tons.format(s.tons)} <span className="text-sm font-normal text-slate-500">ตัน</span>
            </p>
            <p className="text-sm tabular-nums text-slate-600">{formatBaht(s.revenue)}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${s.product} ${share.toFixed(0)}% ของน้ำหนักส่งมอบ`}>
              <div className={`h-full rounded-full ${BAR[s.product] ?? "bg-slate-400"}`} style={{ width: `${share}%` }} />
            </div>
            <p className="mt-1 text-xs text-slate-400">{share.toFixed(0)}% ของน้ำหนักส่งมอบ</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
