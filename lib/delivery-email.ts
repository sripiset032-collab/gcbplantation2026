import { emailButton, emailLayout, escapeHtml, parseEmails, sendEmail, type EmailResult } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tons = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export interface Recipients {
  to: string[];
  cc: string[];
}

/** Reads admin_email / cc_email with the service key (staff cannot read app_settings under RLS). */
export async function loadRecipients(): Promise<Recipients> {
  const admin = createAdminClient();
  const { data } = await admin.from("app_settings").select("admin_email, cc_email").eq("id", 1).maybeSingle<{ admin_email: string | null; cc_email: string | null }>();
  const to = parseEmails(data?.admin_email) ?? [];
  const cc = (parseEmails(data?.cc_email) ?? []).filter((e) => !to.includes(e));
  return { to, cc };
}

function row(label: string, value: string): string {
  return `<tr><td style="padding:7px 0;color:#64748b;font-size:14px;width:38%;vertical-align:top">${escapeHtml(label)}</td><td style="padding:7px 0;font-size:14px;color:#0f172a;vertical-align:top">${value}</td></tr>`;
}

const STATUS_COLOR: Record<string, string> = {
  "รอหลักฐาน PO": "background:#fef3c7;color:#92400e",
  "แนบ PO เรียบร้อย": "background:#e0f2fe;color:#075985",
  "วางบิลแล้ว": "background:#d1fae5;color:#065f46",
};

export type NotifyResult = EmailResult | { ok: false; error: string; skipped: true } | { ok: true; id: string; alreadySent: true };

/** Sends the "new delivery" email to admin once per delivery and stamps admin_notified_at. */
export async function notifyNewDelivery(id: string, baseUrl: string): Promise<NotifyResult> {
  const admin = createAdminClient();
  const { data: d } = await admin
    .from("deliveries")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!d) return { ok: false, error: "ไม่พบรายการส่งมอบ" };
  if (d.admin_notified_at) return { ok: true, id: "", alreadySent: true };

  const { to, cc } = await loadRecipients();
  if (!to.length) return { ok: false, skipped: true, error: "ยังไม่ได้ตั้งอีเมลฝ่ายบัญชี จึงยังไม่ได้ส่งอีเมลแจ้ง (ผู้บริหารตั้งได้ที่แท็บ ตั้งค่า & ทดสอบอีเมล)" };

  // Claim the notification first so two quick calls cannot send twice.
  const stamp = new Date().toISOString();
  const { data: claimed } = await admin.from("deliveries").update({ admin_notified_at: stamp }).eq("id", id).is("admin_notified_at", null).select("id");
  if (!claimed?.length) return { ok: true, id: "", alreadySent: true };

  const [plant, sub, creator] = await Promise.all([
    admin.from("plants").select("*").eq("id", d.plant_id).maybeSingle<{ name: string; code: string; dn_label?: string | null; source?: string | null }>(),
    admin.from("sub_plots").select("name, crop_type").eq("id", d.sub_plot_id).maybeSingle<{ name: string; crop_type: string }>(),
    d.created_by ? admin.from("profiles").select("full_name").eq("id", d.created_by).maybeSingle<{ full_name: string }>() : Promise.resolve({ data: null }),
  ]);
  // Step 20b: sale split over several plots — accounting sees each plot (never on the customer's DN)
  const plots = await loadDeliveryPlots(admin, String(d.id), d.sub_plot_id as string, sub.data?.name ?? "-", Number(d.net_weight_tons));
  const customer = d.customer_id
    ? (await admin.from("customers").select("code, phone").eq("id", d.customer_id).maybeSingle<{ code: string; phone: string | null }>()).data
    : null;
  const phone = customer?.phone?.trim() || "";

  const total = money.format(Number(d.total_amount));
  const status = String(d.po_status);
  const [y, m, dd] = String(d.delivery_date).slice(0, 10).split("-").map(Number);
  const shortDate = `${String(dd).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y + 543}`;
  const weight = tons.format(Number(d.net_weight_tons));
  const product = String(d.product ?? "หญ้าสดสับ");
  const link = (path: string) => `${baseUrl}${path}`;
  const fileLink = (url: string | null, label: string) =>
    url ? `<a href="${escapeHtml(url)}" style="color:#047857;font-weight:600">${escapeHtml(label)}</a>` : '<span style="color:#94a3b8">ไม่มีไฟล์แนบ</span>';

  const big = (label: string, value: string) =>
    `<tr><td style="padding:8px 0;color:#047857;font-size:14px;width:34%;vertical-align:middle">${escapeHtml(label)}</td><td style="padding:8px 0;font-size:20px;font-weight:700;color:#065f46;vertical-align:middle">${value}</td></tr>`;

  const body = `
<p style="margin:0 0 12px;font-size:14px;color:#64748b">แจ้งเตือนการส่งมอบสินค้าใหม่ · ${escapeHtml(String(d.dn_number))}</p>
<div style="margin:0 0 20px;padding:12px 18px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
${big("ชื่อลูกค้า", escapeHtml(String(d.customer_name)) + (customer?.code ? ` <span style="font-size:13px;font-weight:600;color:#047857">(${escapeHtml(customer.code)})</span>` : ""))}
${big("เบอร์โทร", phone ? `<a href="tel:${escapeHtml(phone.replace(/[^0-9+]/g, ""))}" style="color:#065f46;text-decoration:none">${escapeHtml(phone)}</a>` : '<span style="font-size:15px;font-weight:400;color:#64748b">ไม่มีในทะเบียนลูกค้า</span>')}
${big("จำนวน", `${weight} ตัน <span style="font-size:13px;font-weight:400;color:#047857">${escapeHtml(product)} × ฿${money.format(Number(d.price_per_ton))}/ตัน</span>`)}
${big("จำนวนเงิน", `฿${total}`)}
${big("วันที่ส่ง", escapeHtml(shortDate))}
</table>
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
${row("เลขที่ใบส่งสินค้า", escapeHtml(String(d.dn_number)))}
${row("ทะเบียนรถ", escapeHtml(String(d.truck_plate || "-")))}
${row("ต้นทาง", escapeHtml(plant.data ? `${plant.data.name} (${plant.data.code})` : "-"))}
${row(plots.length > 1 ? `แปลง (${plots.length} แปลง)` : "แปลง", plots.map((p) => `${escapeHtml(p.name)} · <strong>${p.estimated ? "≈ " : ""}${tons.format(p.tons)} ตัน</strong>${p.estimated ? ' <span style="font-size:12px;color:#92400e">(ประมาณ)</span>' : ""}`).join("<br>"))}
${row("แหล่ง (Source)", `<strong>${escapeHtml(plant.data?.source || "-")}</strong>`)}
${row("ในใบส่งของ", escapeHtml(plant.data?.dn_label || plant.data?.name || "-"))}
${row("สถานะ PO", `<span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:600;${STATUS_COLOR[status] ?? ""}">${escapeHtml(status)}</span>`)}
${row("เลขที่ PO", escapeHtml(String(d.po_number || "-")))}
${row("ใบชั่งน้ำหนัก", d.weighbridge_ticket_url_2
    ? `${fileLink(d.weighbridge_ticket_url as string | null, "เปิดใบชั่ง ใบที่ 1")} &nbsp;·&nbsp; ${fileLink(d.weighbridge_ticket_url_2 as string, "เปิดใบชั่ง ใบที่ 2")}`
    : fileLink(d.weighbridge_ticket_url as string | null, "เปิดรูปใบชั่ง"))}
${row("หลักฐาน PO", fileLink(d.po_document_url as string | null, "เปิดไฟล์ PO"))}
${row("บันทึกโดย", escapeHtml(creator.data?.full_name || "-"))}
</table>
<div style="margin-top:22px">
${emailButton(link(`/deliveries?po=${d.id}`), status === "รอหลักฐาน PO" ? "อัปเดต PO ในระบบ" : "ตรวจสอบ / อัปเดต PO")}
${emailButton(link(`/dn/${d.id}`), "เปิดใบส่งของ (PDF)", false)}
</div>
${status === "รอหลักฐาน PO" ? '<p style="margin:16px 0 0;font-size:13px;color:#92400e">รายการนี้ยังไม่มีหลักฐาน PO ครบ กรุณาติดตามเลขที่ PO / ไฟล์ PO จากลูกค้า</p>' : ""}`;

  const result = await sendEmail({
    to,
    cc,
    subject: `[GCB] ${d.customer_name}${phone ? ` · โทร ${phone}` : ""} · ${weight} ตัน · ฿${total} · ${shortDate}`,
    html: emailLayout(`ส่งมอบ ${d.dn_number}`, body),
    text: `ชื่อลูกค้า: ${d.customer_name}\nเบอร์โทร: ${phone || "-"}\nจำนวน: ${weight} ตัน (${product})\nจำนวนเงิน: ฿${total}\nวันที่ส่ง: ${shortDate}\nแปลง: ${plots.map((p) => `${p.name} ${tons.format(p.tons)} ตัน${p.estimated ? " (ประมาณ)" : ""}`).join(", ")}\nเลขที่: ${d.dn_number} · สถานะ PO: ${status}\nอัปเดต PO: ${link(`/deliveries?po=${d.id}`)}`,
  });

  if (!result.ok) await admin.from("deliveries").update({ admin_notified_at: null }).eq("id", id);
  return result;
}

/** Plots of a sale with tons; a single entry when the sale is not split (or before SQL 20b). */
export async function loadDeliveryPlots(
  admin: ReturnType<typeof createAdminClient>,
  deliveryId: string,
  subPlotId: string,
  subPlotName: string,
  netTons: number,
): Promise<{ name: string; tons: number; estimated?: boolean }[]> {
  const { data, error } = await admin.from("delivery_plots").select("*").eq("delivery_id", deliveryId);
  const rows = (error ? [] : (data ?? [])) as { sub_plot_id: string; tons: number | string; tons_estimated?: boolean }[];
  if (rows.length < 2) return [{ name: subPlotName, tons: netTons }];
  const { data: subs } = await admin.from("sub_plots").select("id, name").in("id", rows.map((r) => r.sub_plot_id));
  const nameOf = new Map((subs ?? []).map((s) => [s.id as string, s.name as string]));
  return rows
    .map((r) => ({ name: nameOf.get(r.sub_plot_id) ?? "-", tons: Number(r.tons) || 0, estimated: Boolean(r.tons_estimated) }))
    .sort((a, b) => b.tons - a.tons);
}
