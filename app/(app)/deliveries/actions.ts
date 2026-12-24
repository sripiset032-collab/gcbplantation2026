"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PO_STATUSES, PRODUCTS } from "@/lib/constants";
import { NO_PERMISSION, thaiDbError, type ActionResult } from "@/lib/errors";
import { appBaseUrl, emailButton, emailConfig, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";
import { canRecordMoney, isPM } from "@/lib/roles";

export interface DeliveryInput {
  id?: string;
  delivery_date: string;
  plant_id: string;
  sub_plot_id: string;
  customer_id: string | null;
  customer_name: string;
  product: string;
  /** Step 20b: tons per sub-plot when one sale comes from several plots (empty/1 = sub_plot_id only); rai = ไร่ที่ตัด (step 24). Step 65: tons null = ไม่ได้แยกชั่ง ระบบประมาณให้ */
  plots: { sub_plot_id: string; tons: number | null; rai?: number | null }[];
  /** Step 24: สาขา/ที่อยู่ลูกค้าที่เลือก (พิมพ์ในใบส่งสินค้า) */
  customer_branch: string;
  customer_address: string;
  /** Step 24: จำนวนไร่ที่ตัด (ภายใน ไม่แสดงในใบส่งสินค้า) — split = ผลรวมไร่ของแต่ละแปลง */
  cut_rai: number | null;
  /** ผู้ตัดหญ้า: 'วิสาหกิจ' | 'SCG' — only for plants with an SCG grass rate (step 20) */
  cut_by: string | null;
  truck_plate: string;
  net_weight_tons: number;
  price_per_ton: number;
  weighbridge_ticket_url: string | null;
  /** Step 64: ใบชั่งใบที่ 2 */
  weighbridge_ticket_url_2: string | null;
  po_number: string;
  po_document_url: string | null;
  ticket_no: string;
  delivery_photo_url: string | null;
  payment_due_date: string;
  payment_slip_url: string | null;
  /** 'YYYY-MM-DDTHH:mm' in Bangkok time, or "" */
  payment_paid_at: string;
  payment_amount: number | null;
  payment_ref: string;
  payment_memo: string;
}

export interface PoUpdateInput {
  id: string;
  po_number: string;
  po_document_url: string | null;
  po_status: string;
}

export type SaveDeliveryResult = { ok: true; id: string; dnNumber: string } | { ok: false; error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CUT_BY = ["วิสาหกิจ", "SCG"];
const NEEDS_SQL_24 = "ฐานข้อมูลยังไม่อัปเดต กรุณารันไฟล์ SQL ขั้นที่ 24 (step24.sql) ใน Supabase ก่อน (ใช้กับสาขาลูกค้า/จำนวนไร่ที่ตัด)";
const STEP24_COLS = /customer_branch|customer_address|cut_rai/;
const NEEDS_SQL_64 = "ยังแนบใบชั่งใบที่ 2 ไม่ได้ กรุณารันไฟล์ SQL ขั้นที่ 64 (step64-two-weigh-tickets.sql) ใน Supabase ก่อน";
const STEP64_COLS = /weighbridge_ticket_url_2/;
const NEEDS_SQL_65 = "ยังเว้นตันของแต่ละแปลงไม่ได้ กรุณารันไฟล์ SQL ขั้นที่ 65 (step63-64-65-all.sql) ใน Supabase ก่อน (ยังไม่ได้บันทึกรายการนี้)";
const NEEDS_SQL_20 = "ฐานข้อมูลยังไม่อัปเดต กรุณารันไฟล์ SQL ขั้นที่ 20 (step20-multi-plot-cut.sql) ใน Supabase ก่อน";

function refresh() {
  revalidatePath("/deliveries");
  revalidatePath("/dashboard");
  revalidatePath("/activities");
}

export async function saveDelivery(input: DeliveryInput): Promise<SaveDeliveryResult> {
  const { userId, profile } = await requireSession();

  if (!DATE_RE.test(input.delivery_date)) return { ok: false, error: "กรุณาเลือกวันที่ส่งมอบ" };
  if (!input.plant_id || !input.sub_plot_id) return { ok: false, error: "กรุณาเลือก Plant และแปลงย่อย" };
  if (!input.customer_id && !input.customer_name.trim()) return { ok: false, error: "กรุณาเลือกลูกค้า" };
  if (!(PRODUCTS as readonly string[]).includes(input.product)) return { ok: false, error: "กรุณาเลือกสินค้า" };
  if (input.payment_due_date && !DATE_RE.test(input.payment_due_date)) return { ok: false, error: "กำหนดชำระเงินไม่ถูกต้อง" };
  if (input.payment_paid_at && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.payment_paid_at)) return { ok: false, error: "วันที่/เวลาโอนไม่ถูกต้อง" };
  if (input.payment_amount !== null && (!Number.isFinite(input.payment_amount) || input.payment_amount < 0)) return { ok: false, error: "จำนวนเงินที่โอนไม่ถูกต้อง" };
  if (!Number.isFinite(input.net_weight_tons) || input.net_weight_tons <= 0) return { ok: false, error: "น้ำหนักสุทธิต้องมากกว่า 0" };
  if (!Number.isFinite(input.price_per_ton) || input.price_per_ton < 0) return { ok: false, error: "ราคาต่อตันต้องเป็น 0 หรือมากกว่า" };
  if (input.cut_by !== null && !CUT_BY.includes(input.cut_by)) return { ok: false, error: "กรุณาเลือกผู้ตัดหญ้า" };
  const okRai = (x: number | null | undefined) => x == null || (Number.isFinite(x) && x >= 0 && x < 100000);
  if (!okRai(input.cut_rai) || input.plots.some((p) => !okRai(p.rai))) return { ok: false, error: "จำนวนไร่ที่ตัดต้องเป็นตัวเลขไม่ติดลบ" };
  const split = input.plots.length > 1;
  if (split) {
    if (input.plots.some((p) => !p.sub_plot_id)) return { ok: false, error: "กรุณาเลือกแปลงให้ครบทุกแถว" };
    if (new Set(input.plots.map((p) => p.sub_plot_id)).size !== input.plots.length) return { ok: false, error: "เลือกแปลงซ้ำกัน" };
    if (input.plots.some((p) => p.tons !== null && (!Number.isFinite(p.tons) || p.tons <= 0)))
      return { ok: false, error: "ตันของแต่ละแปลงต้องมากกว่า 0 หรือเว้นว่างไว้" };
    const sum = input.plots.reduce((a, p) => a + (p.tons ?? 0), 0);
    const blanks = input.plots.filter((p) => p.tons === null).length;
    // Step 65: แปลงที่เว้นไว้ได้น้ำหนักที่เหลือ (แบ่งในฐานข้อมูล และกำกับว่าเป็นค่าประมาณ)
    if (blanks && input.net_weight_tons - sum < blanks * 0.001)
      return { ok: false, error: `ตันของแปลงที่ใส่ไว้รวมกันได้ ${sum.toFixed(3)} ตัน ไม่เหลือน้ำหนักให้แปลงที่เว้นไว้ (น้ำหนักสุทธิ ${input.net_weight_tons.toFixed(3)} ตัน)` };
    if (!blanks && Math.abs(sum - input.net_weight_tons) > 0.001)
      return { ok: false, error: `ตันของแต่ละแปลงรวมกันได้ ${sum.toFixed(3)} ตัน ต้องเท่ากับน้ำหนักสุทธิ ${input.net_weight_tons.toFixed(3)} ตัน` };
    // main plot of the sale = the one with the most tons
    input.sub_plot_id = [...input.plots].sort((a, b) => (b.tons ?? 0) - (a.tons ?? 0))[0].sub_plot_id;
    // ไร่ที่ตัดรวม = ผลรวมของแต่ละแปลง (ถ้าใส่)
    const rais = input.plots.map((p) => p.rai).filter((x): x is number => x != null);
    if (rais.length) input.cut_rai = Math.round(rais.reduce((a, x) => a + x, 0) * 100) / 100;
  }

  // Step 64: ถ้าเหลือแค่ใบที่ 2 ให้เลื่อนมาเป็นใบที่ 1 (ตัวกรอง/แจ้งเตือน "ไม่มีใบชั่ง" ดูจากใบที่ 1)
  const [ticket1 = null, ticket2 = null] = [input.weighbridge_ticket_url, input.weighbridge_ticket_url_2].filter(Boolean);

  const row = {
    delivery_date: input.delivery_date,
    plant_id: input.plant_id,
    sub_plot_id: input.sub_plot_id,
    customer_name: input.customer_name.trim(),
    product: input.product,
    truck_plate: input.truck_plate.trim(),
    net_weight_tons: Math.round(input.net_weight_tons * 1000) / 1000,
    price_per_ton: Math.round(input.price_per_ton * 100) / 100,
    weighbridge_ticket_url: ticket1,
    po_number: input.po_number.trim() || null,
    po_document_url: input.po_document_url || null,
    ticket_no: input.ticket_no.trim() || null,
    delivery_photo_url: input.delivery_photo_url || null,
    payment_due_date: input.payment_due_date || null,
    payment_slip_url: input.payment_slip_url || null,
    payment_paid_at: input.payment_paid_at ? `${input.payment_paid_at}:00+07:00` : null,
    payment_amount: input.payment_amount === null ? null : Math.round(input.payment_amount * 100) / 100,
    payment_ref: input.payment_ref.trim() || null,
    payment_memo: input.payment_memo.trim() || null,
  };
  // Only sent when chosen, so plants without the SCG option work before the step-20 SQL
  if (input.cut_by) Object.assign(row, { cut_by: input.cut_by });
  // Step 24 columns: only sent when used, so the form still works before the SQL is run
  const branch = (input.customer_branch ?? "").trim();
  const address = (input.customer_address ?? "").trim();
  const cutRai = input.cut_rai == null ? null : Math.round(input.cut_rai * 100) / 100;
  if (branch || address || input.id) Object.assign(row, { customer_branch: branch || null, customer_address: address || null });
  if (cutRai !== null || input.id) Object.assign(row, { cut_rai: cutRai });

  // Step 64 column: same rule
  if (ticket2 || input.id) Object.assign(row, { weighbridge_ticket_url_2: ticket2 });

  const supabase = await createClient();

  if (split && input.plots.some((p) => p.tons === null)) {
    // เช็กก่อนบันทึก เพื่อไม่ให้ได้ใบขายที่ไม่มีแปลงครบ
    const { error } = await supabase.from("delivery_plots").select("tons_estimated").limit(1);
    if (error) return { ok: false, error: /tons_estimated/.test(error.message ?? "") ? NEEDS_SQL_65 : thaiDbError(error) };
  }

  if (input.customer_id) {
    // Store the customer's current name on the delivery (the document keeps the name it was issued with)
    const { data: customer } = await supabase.from("customers").select("name").eq("id", input.customer_id).maybeSingle<{ name: string }>();
    if (!customer) return { ok: false, error: "ไม่พบลูกค้าที่เลือก กรุณาเลือกใหม่" };
    Object.assign(row, { customer_id: input.customer_id, customer_name: customer.name });
  }

  if (input.id) {
    if (!isPM(profile.role)) return { ok: false, error: "แก้ไขรายการขายที่บันทึกแล้วได้เฉพาะ Project manager" };
    let { data, error } = await supabase.from("deliveries").update(row).eq("id", input.id).select("id, dn_number");
    if (error && STEP64_COLS.test(error.message ?? "")) {
      if (ticket2) return { ok: false, error: NEEDS_SQL_64 };
      // SQL ขั้นที่ 64 ยังไม่ได้รัน และไม่ได้ใช้ใบที่ 2: บันทึกแบบเดิม
      delete (row as Record<string, unknown>).weighbridge_ticket_url_2;
      ({ data, error } = await supabase.from("deliveries").update(row).eq("id", input.id).select("id, dn_number"));
    }
    if (error && STEP24_COLS.test(error.message ?? "") && !branch && !address && cutRai === null) {
      // SQL ขั้นที่ 24 ยังไม่ได้รัน และไม่ได้ใช้ช่องใหม่: บันทึกแบบเดิม
      const legacy: Record<string, unknown> = { ...row };
      delete legacy.customer_branch;
      delete legacy.customer_address;
      delete legacy.cut_rai;
      ({ data, error } = await supabase.from("deliveries").update(legacy).eq("id", input.id).select("id, dn_number"));
    }
    if (error && STEP24_COLS.test(error.message ?? "")) return { ok: false, error: NEEDS_SQL_24 };
    if (error && /cut_by/.test(error.message ?? "")) return { ok: false, error: NEEDS_SQL_20 };
    if (error && /product|ticket_no|payment_|delivery_photo/.test(error.message ?? ""))
      return { ok: false, error: "ฐานข้อมูลยังไม่อัปเดต กรุณารันไฟล์ SQL ขั้นที่ 8 และ 9 ใน Supabase ก่อน" };
    if (error) return { ok: false, error: thaiDbError(error) };
    if (!data?.length) return { ok: false, error: NO_PERMISSION };
    const plotError = await savePlots(supabase, data[0].id as string, input.plots, true);
    refresh();
    if (plotError) return { ok: false, error: plotError };
    return { ok: true, id: data[0].id as string, dnNumber: data[0].dn_number as string };
  }

  // dn_number is generated by the database trigger (DN-YYYYMM-XXX)
  const { data, error } = await supabase
    .from("deliveries")
    .insert({ ...row, dn_number: "", created_by: userId })
    .select("id, dn_number")
    .single();
  if (error || !data) {
    if (error && STEP64_COLS.test(error.message ?? "")) return { ok: false, error: NEEDS_SQL_64 };
    if (error?.code === "42501") return { ok: false, error: "คุณบันทึกการส่งมอบได้เฉพาะ Plant ที่ได้รับมอบหมายเท่านั้น" };
    if (error && STEP24_COLS.test(error.message ?? "")) return { ok: false, error: NEEDS_SQL_24 };
    if (error && /cut_by/.test(error.message ?? "")) return { ok: false, error: NEEDS_SQL_20 };
    if (error && /product|ticket_no|payment_|delivery_photo/.test(error.message ?? "")) return { ok: false, error: "ฐานข้อมูลยังไม่อัปเดต กรุณารันไฟล์ SQL ขั้นที่ 8 และ 9 ใน Supabase ก่อน" };
    return { ok: false, error: error ? thaiDbError(error) : "บันทึกไม่สำเร็จ" };
  }

  const plotError = await savePlots(supabase, data.id as string, input.plots, false);
  refresh();
  if (plotError) return { ok: false, error: `บันทึกการขาย ${data.dn_number} แล้ว แต่${plotError}` };
  return { ok: true, id: data.id as string, dnNumber: data.dn_number as string };
}

/** Step 20b: store (or clear) the tons-per-plot split; also re-posts the ค่าหญ้า rows per plot */
async function savePlots(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
  plots: DeliveryInput["plots"],
  editing: boolean,
): Promise<string | null> {
  const split = plots.length > 1;
  if (!split && !editing) return null;
  const { error } = await supabase.rpc("set_delivery_plots", {
    p_delivery: id,
    p_plots: split
      ? plots.map((p) => ({ sub_plot_id: p.sub_plot_id, tons: p.tons === null ? null : Math.round(p.tons * 1000) / 1000, rai: p.rai == null ? null : Math.round(p.rai * 100) / 100 }))
      : [],
  });
  if (!error) return null;
  if (error.code === "PGRST202" || error.code === "42883") {
    return split ? "ยังแบ่งหลายแปลงไม่ได้ กรุณารัน SQL ขั้นที่ 20b (step20b-delivery-plots.sql) ใน Supabase ก่อน" : null;
  }
  return thaiDbError(error);
}

export async function updatePo(input: PoUpdateInput): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (!canRecordMoney(profile.role)) return { ok: false, error: "บทบาทนี้อัปเดต PO ไม่ได้" };
  if (!(PO_STATUSES as readonly string[]).includes(input.po_status)) return { ok: false, error: "สถานะ PO ไม่ถูกต้อง" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("deliveries")
    .update({
      po_number: input.po_number.trim() || null,
      po_document_url: input.po_document_url || null,
      po_status: input.po_status,
    })
    .eq("id", input.id)
    .select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}

export async function deleteDelivery(id: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "ลบรายการขายได้เฉพาะ Project manager (Plantation staff ให้กด “ขอลบ”)" };

  const supabase = await createClient();
  const { data, error } = await supabase.from("deliveries").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };

  refresh();
  return { ok: true };
}

/** Step 24: เลือกผู้ลงนามอิเล็กทรอนิกส์ (ผู้ส่งสินค้า) ในใบส่งสินค้า · null = ไม่ลงนาม */
export async function setDnSigner(deliveryId: string, signerId: string | null): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  if (!canRecordMoney(profile.role)) return { ok: false, error: "บทบาทนี้ลงนามใบส่งสินค้าไม่ได้" };
  const supabase = await createClient();
  if (signerId) {
    const { data: signer } = await supabase.from("dn_signers").select("id, active").eq("id", signerId).maybeSingle<{ id: string; active: boolean }>();
    if (!signer || !signer.active) return { ok: false, error: "ไม่พบผู้ลงนามที่เลือก" };
  }
  const { data, error } = await supabase
    .from("deliveries")
    .update({ dn_signer_id: signerId, dn_signed_at: signerId ? new Date().toISOString() : null, dn_signed_by: signerId ? userId : null })
    .eq("id", deliveryId)
    .select("id");
  if (error && /dn_sign/.test(error.message ?? "")) return { ok: false, error: NEEDS_SQL_24 };
  if (error) return { ok: false, error: thaiDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath(`/dn/${deliveryId}`);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Step 43: คำขอลบรายการขาย — Plantation staff ขอ → Project manager อนุมัติ/ไม่อนุมัติ
// -----------------------------------------------------------------------------
const NEEDS_SQL_43 = "ฐานข้อมูลยังไม่อัปเดต กรุณารันไฟล์ SQL ขั้นที่ 43 (step43-roles.sql) ใน Supabase ก่อน";
const UUID_RE = /^[0-9a-f-]{36}$/i;

function requestDbError(error: { code?: string; message: string }): string {
  if (error.code === "42P01" || /delivery_delete_requests/.test(error.message ?? "")) return NEEDS_SQL_43;
  if (error.code === "23505") return "รายการนี้มีคำขอลบที่รออนุมัติอยู่แล้ว";
  return thaiDbError(error);
}

/** ส่งอีเมลแจ้ง Project manager ทุกคน (ไม่สำเร็จก็ไม่เป็นไร คำขอยังอยู่ในหน้าส่งมอบ) */
async function emailPMs(subject: string, bodyHtml: string, excludeId: string) {
  try {
    if (!emailConfig().hasKey) return;
    const admin = createAdminClient();
    const { data: pms } = await admin.from("profiles").select("id").eq("role", "owner");
    const to: string[] = [];
    for (const p of (pms ?? []) as { id: string }[]) {
      if (p.id === excludeId) continue;
      const { data } = await admin.auth.admin.getUserById(p.id);
      if (data.user?.email) to.push(data.user.email);
    }
    if (!to.length) return;
    const base = await appBaseUrl();
    await sendEmail({
      to,
      subject,
      html: emailLayout(subject, `${bodyHtml}<p style="margin-top:18px">${emailButton(`${base}/deliveries`, "เปิดหน้าส่งมอบเพื่ออนุมัติ")}</p>`),
    });
  } catch {
    // ไม่ต้องทำอะไร
  }
}

export async function requestDeleteDelivery(deliveryId: string, reason: string): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  if (!canRecordMoney(profile.role)) return { ok: false, error: "บทบาทนี้ส่งคำขอลบไม่ได้" };
  if (!UUID_RE.test(deliveryId)) return { ok: false, error: "ไม่พบรายการ" };
  const why = reason.trim().replace(/\s+/g, " ");
  if (why.length < 3) return { ok: false, error: "กรุณาระบุเหตุผลที่ต้องการลบ (อย่างน้อย 3 ตัวอักษร)" };
  if (why.length > 500) return { ok: false, error: "เหตุผลยาวเกิน 500 ตัวอักษร" };

  const supabase = await createClient();
  const { data: d } = await supabase
    .from("deliveries")
    .select("id, dn_number, delivery_date, customer_name, net_weight_tons, price_per_ton, plant_id")
    .eq("id", deliveryId)
    .maybeSingle<{ id: string; dn_number: string; delivery_date: string; customer_name: string; net_weight_tons: number; price_per_ton: number; plant_id: string }>();
  if (!d) return { ok: false, error: "ไม่พบรายการขายนี้" };
  const { data: plant } = await supabase.from("plants").select("name").eq("id", d.plant_id).maybeSingle<{ name: string }>();
  const tons = Number(d.net_weight_tons);
  const amount = Math.round(tons * Number(d.price_per_ton) * 100) / 100;
  const snapshot = { date: String(d.delivery_date).slice(0, 10), customer: d.customer_name, tons, amount, plant: plant?.name ?? "" };

  const { error } = await supabase.from("delivery_delete_requests").insert({
    delivery_id: d.id,
    dn_number: d.dn_number,
    snapshot,
    reason: why,
    requested_by: userId,
  });
  if (error) return { ok: false, error: requestDbError(error) };

  await emailPMs(
    `ขออนุมัติลบรายการขาย ${d.dn_number}`,
    `<p style="margin:0 0 10px">${escapeHtml(profile.full_name || "ผู้ใช้")} ขอลบรายการขาย <b>${escapeHtml(d.dn_number)}</b></p>
     <p style="margin:0 0 6px;color:#475569">${escapeHtml(snapshot.date)} · ${escapeHtml(d.customer_name)} · ${tons.toLocaleString("th-TH")} ตัน · ${amount.toLocaleString("th-TH")} บาท</p>
     <p style="margin:0;color:#0f172a">เหตุผล: ${escapeHtml(why)}</p>`,
    userId,
  );
  revalidatePath("/deliveries");
  return { ok: true };
}

/** PM: อนุมัติ (= ลบรายการขายจริง) หรือไม่อนุมัติ */
export async function decideDeleteRequest(requestId: string, approve: boolean, note: string): Promise<ActionResult> {
  const { userId, profile } = await requireSession();
  if (profile.role !== "owner") return { ok: false, error: "อนุมัติคำขอลบได้เฉพาะ Project manager" };
  if (!UUID_RE.test(requestId)) return { ok: false, error: "ไม่พบคำขอ" };

  const supabase = await createClient();
  const { data: req, error: readError } = await supabase
    .from("delivery_delete_requests")
    .select("id, delivery_id, status")
    .eq("id", requestId)
    .maybeSingle<{ id: string; delivery_id: string | null; status: string }>();
  if (readError) return { ok: false, error: requestDbError(readError) };
  if (!req || req.status !== "pending") return { ok: false, error: "คำขอนี้ถูกตัดสินไปแล้ว" };

  const decision = {
    status: approve ? "approved" : "rejected",
    decided_by: userId,
    decided_at: new Date().toISOString(),
    decision_note: note.trim().slice(0, 500) || null,
  };
  const { error } = await supabase.from("delivery_delete_requests").update(decision).eq("id", requestId).eq("status", "pending");
  if (error) return { ok: false, error: requestDbError(error) };

  if (approve && req.delivery_id) {
    const { data, error: delError } = await supabase.from("deliveries").delete().eq("id", req.delivery_id).select("id");
    if (delError || !data?.length) {
      // ลบไม่สำเร็จ: คืนคำขอเป็นรออนุมัติ
      await supabase.from("delivery_delete_requests").update({ status: "pending", decided_by: null, decided_at: null }).eq("id", requestId);
      return { ok: false, error: delError ? thaiDbError(delError) : NO_PERMISSION };
    }
  }
  refresh();
  return { ok: true };
}

/** ผู้ขอยกเลิกคำขอของตัวเอง (ยังไม่ถูกตัดสิน) */
export async function cancelDeleteRequest(requestId: string): Promise<ActionResult> {
  await requireSession();
  if (!UUID_RE.test(requestId)) return { ok: false, error: "ไม่พบคำขอ" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("delivery_delete_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id");
  if (error) return { ok: false, error: requestDbError(error) };
  if (!data?.length) return { ok: false, error: NO_PERMISSION };
  revalidatePath("/deliveries");
  return { ok: true };
}
