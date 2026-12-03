import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { Sprout } from "lucide-react";
import { PrintToolbar } from "@/components/dn/print-toolbar";
import { requireSession } from "@/lib/auth";
import { bahtText } from "@/lib/baht-text";
import { createClient } from "@/lib/supabase/server";


const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const longDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "UTC" });
const tons = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

interface Row {
  id: string;
  dn_number: string;
  delivery_date: string;
  plant_id: string;
  sub_plot_id: string;
  customer_name: string;
  truck_plate: string;
  net_weight_tons: number | string;
  price_per_ton: number | string;
  total_amount: number | string;
  weighbridge_ticket_url: string | null;
  po_number: string | null;
  created_by: string | null;
}

const loadDelivery = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await requireSession();
  const supabase = await createClient();
  const { data } = await supabase
    .from("deliveries")
    .select(
      "id, dn_number, delivery_date, plant_id, sub_plot_id, customer_name, truck_plate, net_weight_tons, price_per_ton, total_amount, weighbridge_ticket_url, po_number, created_by",
    )
    .eq("id", id)
    .maybeSingle<Row>();
  return data;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await loadDelivery((await params).id);
  // Browsers use the page title as the default PDF file name.
  return { title: { absolute: d ? `${d.dn_number} ${d.customer_name}` : "ใบส่งของ" } };
}

export default async function DeliveryNotePage({ params }: { params: Promise<{ id: string }> }) {
  const d = await loadDelivery((await params).id);
  if (!d) notFound();
  const supabase = await createClient();

  const [plantRes, subRes, creatorRes] = await Promise.all([
    supabase.from("plants").select("name, code, location").eq("id", d.plant_id).maybeSingle<{ name: string; code: string; location: string | null }>(),
    supabase.from("sub_plots").select("name, crop_type").eq("id", d.sub_plot_id).maybeSingle<{ name: string; crop_type: string }>(),
    d.created_by
      ? supabase.from("profiles").select("full_name").eq("id", d.created_by).maybeSingle<{ full_name: string }>()
      : Promise.resolve({ data: null }),
  ]);
  const plant = plantRes.data;
  const sub = subRes.data;
  const creator = creatorRes.data?.full_name ?? "";

  const weight = Number(d.net_weight_tons);
  const price = Number(d.price_per_ton);
  const total = Number(d.total_amount);
  const date = String(d.delivery_date).slice(0, 10);

  return (
    <div className="dn-root min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 12mm 14mm; }
        @media print {
          html, body { background: #fff !important; }
          .dn-sheet { box-shadow: none !important; border: 0 !important; margin: 0 !important; padding: 0 !important; width: auto !important; min-height: 0 !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <PrintToolbar title={`${d.dn_number} ${d.customer_name}`} />

      <article className="dn-sheet mx-auto w-full max-w-[210mm] bg-white p-6 text-[13px] leading-relaxed text-slate-800 shadow-sm sm:min-h-[297mm] sm:p-[14mm] print:max-w-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-emerald-700 pb-4">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-xl bg-emerald-700 text-white">
              <Sprout className="size-7" aria-hidden />
            </span>
            <div className="leading-tight">
              <p className="text-xl font-bold tracking-tight text-slate-900">GCB Plantation</p>
              <p className="text-xs text-slate-500">หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล</p>
            </div>
          </div>
          <div className="text-right">
            <h1 className="text-xl font-bold text-emerald-800">ใบส่งของ</h1>
            <p className="text-xs tracking-widest text-slate-500">DELIVERY NOTE</p>
          </div>
        </header>

        <section className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-xs text-slate-500">ลูกค้า / Customer</p>
            <p className="mt-0.5 text-base font-semibold text-slate-900">{d.customer_name}</p>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              <dt className="text-slate-500">ทะเบียนรถ</dt>
              <dd>{d.truck_plate || "-"}</dd>
              <dt className="text-slate-500">ต้นทาง</dt>
              <dd>
                {plant ? `${plant.name} (${plant.code})` : "-"}
                {sub ? ` · ${sub.name}` : ""}
                {plant?.location ? ` · ${plant.location}` : ""}
              </dd>
            </dl>
          </div>
          <dl className="grid grid-cols-[auto_auto] content-start gap-x-4 gap-y-1 rounded-lg border border-slate-200 p-3">
            <dt className="text-slate-500">เลขที่ / No.</dt>
            <dd className="font-semibold text-slate-900">{d.dn_number}</dd>
            <dt className="text-slate-500">วันที่ / Date</dt>
            <dd>{longDate.format(new Date(`${date}T00:00:00Z`))}</dd>
            <dt className="text-slate-500">เลขที่ PO</dt>
            <dd>{d.po_number || "-"}</dd>
          </dl>
        </section>

        <table className="mt-5 w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-emerald-700 text-white">
              <th scope="col" className="w-10 px-2 py-2 text-center font-medium">ลำดับ</th>
              <th scope="col" className="px-2 py-2 text-left font-medium">รายการ</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">น้ำหนักสุทธิ (ตัน)</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">ราคา/ตัน (บาท)</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">จำนวนเงิน (บาท)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-200 align-top">
              <td className="px-2 py-3 text-center">1</td>
              <td className="px-2 py-3">
                <p className="font-medium text-slate-900">{sub?.crop_type ?? "พืชพลังงาน"}</p>
                <p className="text-xs text-slate-500">
                  แปลงย่อย: {sub?.name ?? "-"}
                  {d.weighbridge_ticket_url ? " · อ้างอิงใบชั่งน้ำหนักที่แนบในระบบ" : ""}
                </p>
              </td>
              <td className="px-2 py-3 text-right tabular-nums">{tons.format(weight)}</td>
              <td className="px-2 py-3 text-right tabular-nums">{money.format(price)}</td>
              <td className="px-2 py-3 text-right tabular-nums">{money.format(total)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className="px-2 pt-3 align-top">
                <p className="rounded-md bg-slate-50 px-3 py-2 text-slate-700">({bahtText(total)})</p>
              </td>
              <th scope="row" className="px-2 pt-3 text-right align-top font-semibold">รวมทั้งสิ้น</th>
              <td className="px-2 pt-3 text-right align-top text-base font-bold tabular-nums text-slate-900">{money.format(total)}</td>
            </tr>
          </tfoot>
        </table>

        <p className="mt-6 text-xs text-slate-500">ได้รับสินค้าตามรายการข้างต้นไว้ถูกต้องและอยู่ในสภาพเรียบร้อยแล้ว</p>

        <section className="mt-14 grid grid-cols-3 gap-6 text-center">
          {[
            { label: "ผู้ส่งของ", name: creator },
            { label: "ผู้รับของ", name: "" },
            { label: "ผู้ตรวจสอบ", name: "" },
          ].map((s) => (
            <div key={s.label} className="min-w-0">
              <div className="h-10 border-b border-dotted border-slate-400" />
              <p className="mt-1 truncate text-slate-600">{s.name ? `(${s.name})` : "(.......................)"}</p>
              <p className="font-medium text-slate-800">{s.label}</p>
              <p className="mt-2 text-xs text-slate-500">วันที่ ......./......./.......</p>
            </div>
          ))}
        </section>

        <footer className="mt-12 border-t border-slate-200 pt-2 text-center text-[11px] text-slate-400">
          เอกสารออกจากระบบ GCB Plantation · {d.dn_number}
        </footer>
      </article>
    </div>
  );
}
