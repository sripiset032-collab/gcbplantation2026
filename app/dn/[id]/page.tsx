/* eslint-disable @next/next/no-img-element -- evidence photos come from Supabase Storage at print time */
import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { PrintToolbar } from "@/components/dn/print-toolbar";
import { SignerPicker } from "@/components/dn/signer-picker";
import { loadDnSigners, signatureText } from "@/lib/dn-signers";
import { requireSeeSales } from "@/lib/auth";
import { bahtText } from "@/lib/baht-text";
import { PRODUCT_DOC } from "@/lib/constants";
import { addDays, loadDocumentSettings, maskAccount } from "@/lib/document-settings";
import { createClient } from "@/lib/supabase/server";

interface Row {
  id: string;
  dn_number: string;
  delivery_date: string;
  plant_id: string;
  customer_id?: string | null;
  customer_name: string;
  product?: string | null;
  truck_plate: string;
  net_weight_tons: number | string;
  price_per_ton: number | string;
  total_amount: number | string;
  weighbridge_ticket_url: string | null;
  weighbridge_ticket_url_2?: string | null;
  po_number: string | null;
  ticket_no?: string | null;
  delivery_photo_url?: string | null;
  payment_due_date?: string | null;
  payment_slip_url?: string | null;
  payment_paid_at?: string | null;
  payment_amount?: number | string | null;
  payment_ref?: string | null;
  payment_memo?: string | null;
  customer_branch?: string | null;
  customer_address?: string | null;
  dn_signer_id?: string | null;
  dn_signed_at?: string | null;
}

const NAVY = "#1f3a5f";
const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tonsFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const kgFmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
const price = (v: number) => (Number.isInteger(v) ? new Intl.NumberFormat("th-TH").format(v) : money.format(v));
const isPdf = (url: string) => url.toLowerCase().split("?")[0].endsWith(".pdf");

/** 2026-11-26 -> 26/11/2569 */
function thaiDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y + 543}`;
}

/** ISO timestamp -> "26 พ.ย. 2569 เวลา 11:45 น." in Bangkok time */
function thaiDateTime(iso: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).format(d);
  const time = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" }).format(d);
  return `${date} เวลา ${time} น.`;
}

const shortBank = (name: string) => name.replace(/^ธนาคาร/, "ธ.").replace(/\s*จำกัด\s*\(มหาชน\)\s*$/, "").trim();

const loadDelivery = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await requireSeeSales();
  const supabase = await createClient();
  const { data } = await supabase.from("deliveries").select("*").eq("id", id).maybeSingle<Row>();
  return data;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await loadDelivery((await params).id);
  // Browsers use the page title as the default PDF file name.
  return { title: { absolute: d ? `${d.dn_number} ${d.customer_name}` : "ใบส่งสินค้า" } };
}

function DocHeader({ th, en, right }: { th: string; en: string; right: string }) {
  return (
    <header className="flex items-end justify-between gap-4 border-b-4 pb-2" style={{ borderColor: NAVY }}>
      <div className="min-w-0">
        <p className="text-xl font-bold sm:text-2xl" style={{ color: NAVY }}>
          {th}
        </p>
        {en && <p className="text-xs text-slate-500">{en}</p>}
      </div>
      <p className="shrink-0 text-right text-xs text-slate-500">{right}</p>
    </header>
  );
}

function Sheet({ children, last = false }: { children: React.ReactNode; last?: boolean }) {
  return (
    <article
      className={`dn-sheet mx-auto mb-6 w-full max-w-[210mm] bg-white p-5 text-[13px] leading-relaxed text-slate-800 shadow-sm sm:min-h-[297mm] sm:p-[14mm] print:mb-0 print:max-w-none ${last ? "" : "dn-break"}`}
    >
      {children}
    </article>
  );
}

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 py-1.5 text-sm font-semibold text-white" style={{ backgroundColor: NAVY }}>
      {children}
    </p>
  );
}

/** เส้นว่างให้เซ็นด้วยมือ สูงเท่าช่องลายเซ็นอิเล็กทรอนิกส์ ชื่อสองฝั่งจึงอยู่ระดับเดียวกัน */
function SignLine({ note = false }: { note?: boolean }) {
  return (
    <div>
      <p className="flex items-end justify-center gap-1">
        <span className="shrink-0">ลงชื่อ</span>
        <span className="inline-flex h-14 w-52 border-b border-dotted border-slate-500" />
      </p>
      {note && <p className="mt-0.5 text-[10px]">&nbsp;</p>}
    </div>
  );
}

function Evidence({ url, alt, maxH }: { url: string; alt: string; maxH: string }) {
  if (isPdf(url)) {
    return (
      <p className="p-4 text-sm">
        ไฟล์ PDF แนบในระบบ:{" "}
        <a href={url} className="break-all text-sky-700 underline">
          {url}
        </a>
      </p>
    );
  }
  return <img src={url} alt={alt} className="mx-auto block w-full object-contain" style={{ maxHeight: maxH }} />;
}

export default async function DeliveryNotePage({ params }: { params: Promise<{ id: string }> }) {
  const d = await loadDelivery((await params).id);
  if (!d) notFound();
  const { profile } = await requireSeeSales();
  const supabase = await createClient();

  const [plantRes, customerRes, doc, signerList] = await Promise.all([
    supabase.from("plants").select("*").eq("id", d.plant_id).maybeSingle<{ name: string; dn_label?: string | null; source?: string | null }>(),
    d.customer_id
      ? supabase.from("customers").select("*").eq("id", d.customer_id).maybeSingle<{ notes?: string | null; payment_terms_days?: number | null }>()
      : Promise.resolve({ data: null }),
    loadDocumentSettings(supabase),
    loadDnSigners(supabase),
  ]);
  const signer = d.dn_signer_id ? (signerList.signers.find((s) => s.id === d.dn_signer_id) ?? null) : null;
  const signedDate = d.dn_signed_at
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date(d.dn_signed_at))
    : null;
  const plant = plantRes.data;
  const customer = customerRes.data;

  const product = d.product?.trim() || "หญ้าสดสับ";
  const productDoc = PRODUCT_DOC[product] ?? { th: product, en: "" };
  const plantLabel = plant?.dn_label?.trim() || plant?.name || "";
  const weight = Number(d.net_weight_tons);
  const unitPrice = Number(d.price_per_ton);
  const total = Number(d.total_amount);
  const date = String(d.delivery_date).slice(0, 10);
  const due = d.payment_due_date ? String(d.payment_due_date).slice(0, 10) : addDays(date, customer?.payment_terms_days ?? doc.payment_terms_days);
  const paidAmount = d.payment_amount === null || d.payment_amount === undefined ? total : Number(d.payment_amount);
  const tickets = [d.weighbridge_ticket_url, d.weighbridge_ticket_url_2].filter((u): u is string => Boolean(u));
  const hasAttachments = Boolean(tickets.length || d.delivery_photo_url);
  const hasPayment = Boolean(d.payment_slip_url || d.payment_paid_at || d.payment_ref);
  // ที่อยู่/หมายเหตุยาวมาก: ตัดแถวว่างในตารางตอนพิมพ์ เพื่อให้ลายเซ็นยังอยู่หน้าเดียวกัน
  const longText =
    (d.customer_address ?? "").length + (customer?.notes ?? "").length > 160 || (d.customer_address ?? "").trim().split("\n").length > 3;
  const companyTh = doc.company_name_th || "GCB Plantation";
  const attachRight = `เอกสารแนบ • เลขที่ ${d.dn_number}`;
  // Source (แหล่ง) is internal: shown in the accounting email, not on the customer DN (tid 2026-12-15)
  const itemNote = [plantLabel, d.truck_plate && `ทะเบียนรถ ${d.truck_plate}`].filter(Boolean).join(" · ");

  return (
    <div className="dn-root min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          html, body { background: #fff !important; }
          .dn-sheet { box-shadow: none !important; margin: 0 !important; padding: 12mm 14mm !important; width: auto !important; min-height: 0 !important; }
          .dn-break { break-after: page; }
          /* ใบส่งสินค้าต้องจบในหน้าเดียว: ลายเซ็นห้ามถูกตัดครึ่งหรือหล่นไปหน้าถัดไป */
          .dn-sign { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <PrintToolbar title={`${d.dn_number} ${d.customer_name}`} />
      <SignerPicker
        deliveryId={d.id}
        canSign={profile.role === "owner" || profile.role === "staff" || profile.role === "accounting"}
        current={d.dn_signer_id ?? null}
        signers={signerList.signers
          .filter((s) => s.active || s.id === d.dn_signer_id)
          .map((s) => ({ id: s.id, label: `${s.account} (${s.nameTh})` }))}
      />

      {/* ---------- Page 1: delivery note ---------- */}
      <Sheet last={!hasAttachments && !hasPayment}>
        <DocHeader th={companyTh} en={doc.company_name_en} right="ต้นฉบับ (สำหรับลูกค้าลงนามส่งคืน)" />

        <h1 className="mt-6 text-3xl font-bold sm:text-4xl print:mt-3 print:text-3xl" style={{ color: NAVY }}>
          ใบส่งสินค้า / ใบรับสินค้า
        </h1>
        <p className="text-sm text-slate-500 italic">Delivery Note{productDoc.en ? ` — ${productDoc.en}` : ""}</p>

        <section className="mt-4 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[15px] print:mt-3 print:flex-nowrap print:leading-normal">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6">
            <dt>ลูกค้า :</dt>
            <dd className="font-medium">
              {d.customer_name}
              {d.customer_branch ? ` (${d.customer_branch})` : ""}
            </dd>
            {d.customer_address && (
              <>
                <dt>ที่อยู่ :</dt>
                <dd className="max-w-[95mm] text-[14px] leading-snug whitespace-pre-line">{d.customer_address}</dd>
              </>
            )}
            <dt>วันที่ส่งสินค้า :</dt>
            <dd>{thaiDate(date)}</dd>
          </dl>
          <dl className="grid grid-cols-[auto_auto] content-start gap-x-1 text-right print:shrink-0 print:whitespace-nowrap">
            <dt>เลขที่ :</dt>
            <dd className="text-left font-medium">{d.dn_number}</dd>
            <dt>อ้างอิง :</dt>
            <dd className="text-left">{d.po_number || "........................"}</dd>
          </dl>
        </section>

        <table className="mt-4 w-full border-collapse text-[14px] print:mt-3 print:leading-normal">
          <thead>
            <tr className="text-white" style={{ backgroundColor: NAVY }}>
              <th scope="col" className="w-14 px-2 py-2 font-semibold">ลำดับ</th>
              <th scope="col" className="px-2 py-2 font-semibold">รายการสินค้า</th>
              <th scope="col" className="w-20 px-2 py-2 text-center leading-tight font-semibold">
                จำนวน
                <br />
                (ตัน)
              </th>
              <th scope="col" className="w-14 px-2 py-2 font-semibold">หน่วย</th>
              <th scope="col" className="w-28 px-2 py-2 text-center leading-tight font-semibold">
                ราคาต่อหน่วย
                <br />
                (บาท/ตัน)
              </th>
              <th scope="col" className="w-28 px-2 py-2 text-center leading-tight font-semibold">
                จำนวนเงิน
                <br />
                (บาท)
              </th>
            </tr>
          </thead>
          <tbody className="[&_td]:border [&_td]:border-slate-300">
            <tr className="bg-slate-50 align-top">
              <td className="px-2 py-2 text-center">1</td>
              <td className="px-2 py-2">
                <p>{productDoc.th}</p>
                {itemNote && <p className="text-xs text-slate-500">{itemNote}</p>}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{tonsFmt.format(weight)}</td>
              <td className="px-2 py-2 text-center">ตัน</td>
              <td className="px-2 py-2 text-right tabular-nums">{price(unitPrice)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{money.format(total)}</td>
            </tr>
            {[0, 1].map((i) => (
              <tr key={i} className={longText ? "h-8 print:hidden" : "h-8 print:h-6"}>
                <td />
                <td />
                <td />
                <td />
                <td />
                <td />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-y-4 border-double" style={{ borderColor: NAVY, backgroundColor: "#eef2f7" }}>
              <th scope="row" colSpan={5} className="px-2 py-2 text-right text-base font-bold" style={{ color: NAVY }}>
                รวมเป็นเงินทั้งสิ้น
              </th>
              <td className="border-l border-slate-300 px-2 py-2 text-right text-base font-bold tabular-nums" style={{ color: NAVY }}>
                {money.format(total)}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-2 text-right text-base font-bold" style={{ color: NAVY }}>
          ({bahtText(total)})
        </p>

        <section className="mt-5 text-[14px] print:mt-3 print:leading-normal">
          <p className="font-bold text-slate-600">หมายเหตุ :</p>
          <p className="font-bold text-red-700">
            1. กำหนดชำระเงินภายในวันที่ {thaiDate(due)}
            {customer?.notes ? ` (${customer.notes})` : ""}
          </p>
          <p className="text-slate-600">2. กรุณาตรวจสอบสินค้า ลงนามรับสินค้า และส่งเอกสารฉบับนี้กลับคืนบริษัทฯ</p>
        </section>

        {doc.bank_account_no && (
          <section className="mt-5 border border-slate-300 text-[14px] print:mt-3 print:leading-normal">
            <Bar>ช่องทางการชำระเงิน (โอนเข้าบัญชี)</Bar>
            <dl className="grid grid-cols-[30%_1fr] [&>*]:px-4 [&>*]:py-1.5 print:[&>*]:py-1 [&>dt]:text-slate-600">
              <dt className="bg-slate-50">ธนาคาร</dt>
              <dd className="bg-slate-50">{doc.bank_name}</dd>
              <dt>สาขา</dt>
              <dd>{doc.bank_branch || "-"}</dd>
              <dt className="bg-slate-50">เลขที่บัญชี</dt>
              <dd className="bg-slate-50 text-xl font-bold tracking-wide" style={{ color: NAVY }}>
                {doc.bank_account_no}
              </dd>
              <dt>ชื่อบัญชี</dt>
              <dd>{doc.bank_account_name}</dd>
            </dl>
          </section>
        )}

        <div className="dn-sign print:pt-4">
          <p className="mt-6 text-center print:mt-0 text-base text-slate-700 italic">ได้รับสินค้าตามรายการข้างต้นไว้ถูกต้องครบถ้วนและอยู่ในสภาพเรียบร้อยแล้ว</p>
          <section className="mt-8 grid print:mt-3 grid-cols-2 gap-6 text-center text-[14px]">
            {/* ผู้ส่งสินค้า: ลายเซ็นอิเล็กทรอนิกส์ (step 24) หรือเว้นว่างให้เซ็นมือ */}
            <div className="min-w-0 space-y-1.5">
              {signer ? (
                <div className="relative">
                  <p className="flex items-end justify-center gap-1">
                    <span className="shrink-0">ลงชื่อ</span>
                    <span className="relative inline-flex h-14 w-52 items-end justify-center border-b border-dotted border-slate-500">
                      {signer.signatureUrl ? (
                        <img src={signer.signatureUrl} alt={`ลายเซ็น ${signer.nameTh}`} className="absolute bottom-0.5 max-h-14 max-w-full object-contain" />
                      ) : (
                        <span className="dn-signature absolute bottom-0.5 text-[26px] whitespace-nowrap" style={{ color: NAVY }}>
                          {signatureText(signer)}
                        </span>
                      )}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">ลงนามอิเล็กทรอนิกส์{signedDate ? ` ${thaiDate(signedDate)}` : ""}</p>
                </div>
              ) : (
                <SignLine />
              )}
              <p className="truncate">({signer ? signer.nameTh : "........................................"})</p>
              {signer?.position && <p className="text-xs text-slate-600">{signer.position}</p>}
              <p className="font-bold">ผู้ส่งสินค้า</p>
              <p>วันที่ {signer && signedDate ? thaiDate(signedDate) : "......../......../........"}</p>
            </div>
            <div className="min-w-0 space-y-1.5">
              <SignLine note={Boolean(signer)} />
              <p className="truncate">( {d.customer_name} )</p>
              <p className="font-bold">ผู้รับสินค้า</p>
              <p>วันที่ ......../......../........</p>
            </div>
          </section>
        </div>
      </Sheet>

      {/* ---------- Page 2: weighbridge ticket + delivery photo ---------- */}
      {hasAttachments && (
        <Sheet last={!hasPayment}>
          <DocHeader th={companyTh} en={doc.company_name_en} right={attachRight} />
          <h2 className="mt-6 text-2xl font-bold sm:text-3xl" style={{ color: NAVY }}>
            เอกสารแนบ : {tickets.length ? `ใบตั๋วชั่งน้ำหนัก${tickets.length > 1 ? ` (${tickets.length} ใบ)` : ""}` : "ภาพถ่ายการส่งสินค้า"}
          </h2>
          <p className="text-sm text-slate-500 italic">
            ลูกค้า {d.customer_name} • สินค้า {productDoc.th} • วันที่ส่ง {thaiDate(date)}
          </p>

          {tickets.length > 0 && (
            <figure className="mt-4 break-inside-avoid border border-slate-300">
              <Bar>
                {d.ticket_no ? `${d.ticket_no}  |  ` : ""}วันที่ {thaiDate(date)} | น้ำหนักสุทธิ {kgFmt.format(weight * 1000)} กก. ({tonsFmt.format(weight)} ตัน)
              </Bar>
              {tickets.length === 1 ? (
                <Evidence url={tickets[0]} alt="ใบตั๋วชั่งน้ำหนัก" maxH="75mm" />
              ) : (
                // 2 ใบ: มีรูปส่งสินค้าด้วย = วางคู่กัน, ไม่มีรูป = เรียงบนล่างให้ใหญ่ขึ้น (จบในหน้าเดียวทั้งสองแบบ)
                <div className={d.delivery_photo_url ? "grid grid-cols-2 divide-x divide-slate-300" : "divide-y divide-slate-300"}>
                  {tickets.map((url, i) => (
                    <div key={url} className="min-w-0">
                      <p className="bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">ใบที่ {i + 1}</p>
                      <Evidence url={url} alt={`ใบตั๋วชั่งน้ำหนัก ใบที่ ${i + 1}`} maxH={d.delivery_photo_url ? "80mm" : "92mm"} />
                    </div>
                  ))}
                </div>
              )}
            </figure>
          )}

          {d.delivery_photo_url && (
            <>
              {tickets.length > 0 && (
                <h3 className="mt-6 text-lg font-bold" style={{ color: NAVY }}>
                  ภาพถ่ายการส่งสินค้า
                </h3>
              )}
              <figure className="mt-2 break-inside-avoid border border-slate-300">
                <Bar>
                  วันที่ {thaiDate(date)} | ส่ง{productDoc.th}ถึงลูกค้า
                </Bar>
                <Evidence url={d.delivery_photo_url} alt="ภาพถ่ายการส่งสินค้า" maxH={tickets.length > 1 ? "95mm" : tickets.length ? "105mm" : "190mm"} />
              </figure>
            </>
          )}
        </Sheet>
      )}

      {/* ---------- Page 3: payment proof ---------- */}
      {hasPayment && (
        <Sheet last>
          <DocHeader th={companyTh} en={doc.company_name_en} right={attachRight} />
          <h2 className="mt-6 text-2xl font-bold sm:text-3xl" style={{ color: NAVY }}>
            เอกสารแนบ : หลักฐานการชำระเงิน
          </h2>
          <p className="text-sm text-slate-500 italic">
            ลูกค้า {d.customer_name} • สินค้า {productDoc.th} {tonsFmt.format(weight)} ตัน
          </p>

          <div className="mt-4 grid gap-5 sm:grid-cols-2 print:grid-cols-2">
            <div className="space-y-4">
              <table className="w-full border-collapse text-[14px] [&_td]:border [&_td]:border-slate-300 [&_td]:px-3 [&_td]:py-2 [&_th]:border [&_th]:border-slate-300 [&_th]:px-3 [&_th]:py-2">
                <tbody>
                  {(
                    [
                      ["อ้างอิงใบส่งสินค้า", d.dn_number],
                      ["ผู้ชำระ", d.customer_name],
                      ["ผู้รับเงิน", doc.bank_account_name ? `${doc.bank_account_name} (${shortBank(doc.bank_name)} ${maskAccount(doc.bank_account_no)})` : companyTh],
                      ["วันที่/เวลาโอน", d.payment_paid_at ? thaiDateTime(d.payment_paid_at) : "-"],
                      ["จำนวนเงิน", `${money.format(paidAmount)} บาท`],
                      ["เลขที่รายการ", d.payment_ref || "-"],
                      ["บันทึกช่วยจำ", d.payment_memo || "-"],
                    ] as const
                  ).map(([label, value], i) => (
                    <tr key={label} className={i % 2 ? "bg-slate-50" : ""}>
                      <th scope="row" className="w-[38%] text-left font-normal">
                        {label}
                      </th>
                      <td className={label === "จำนวนเงิน" ? "text-lg font-bold" : "break-words"} style={label === "จำนวนเงิน" ? { color: NAVY } : undefined}>
                        {value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {Math.abs(paidAmount - total) < 0.005 ? (
                <div className="rounded-md border border-emerald-700 bg-emerald-50 px-3 py-2 text-emerald-800">
                  <p className="font-bold">✓ ได้รับชำระเงินครบถ้วนตามใบส่งสินค้าเลขที่ {d.dn_number}</p>
                  <p className="text-sm">
                    ยอดตามใบส่งสินค้า {money.format(total)} บาท = ยอดโอน {money.format(paidAmount)} บาท
                  </p>
                </div>
              ) : (
                <div className="rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-amber-900">
                  <p className="font-bold">ยอดโอนไม่ตรงกับใบส่งสินค้า</p>
                  <p className="text-sm">
                    ยอดตามใบส่งสินค้า {money.format(total)} บาท · ยอดโอน {money.format(paidAmount)} บาท · ต่างกัน {money.format(paidAmount - total)} บาท
                  </p>
                </div>
              )}
            </div>
            {d.payment_slip_url && (
              <figure className="border border-slate-300">
                <Bar>สลิปโอนเงิน</Bar>
                <Evidence url={d.payment_slip_url} alt="สลิปโอนเงิน" maxH="200mm" />
              </figure>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
