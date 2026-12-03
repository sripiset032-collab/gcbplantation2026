import { emailButton, emailLayout, escapeHtml, parseEmails, sendEmail, type EmailResult } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tons = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 3 });
const longDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "UTC" });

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

  const total = money.format(Number(d.total_amount));
  const status = String(d.po_status);
  const date = longDate.format(new Date(`${String(d.delivery_date).slice(0, 10)}T00:00:00Z`));
  const link = (path: string) => `${baseUrl}${path}`;
  const fileLink = (url: string | null, label: string) =>
    url ? `<a href="${escapeHtml(url)}" style="color:#047857;font-weight:600">${escapeHtml(label)}</a>` : '<span style="color:#94a3b8">ไม่มีไฟล์แนบ</span>';

  const body = `
<p style="margin:0 0 4px;font-size:14px;color:#64748b">แจ้งเตือนการส่งมอบสินค้าใหม่</p>
<h1 style="margin:0 0 16px;font-size:22px;color:#0f172a">${escapeHtml(String(d.dn_number))} · ${escapeHtml(String(d.customer_name))}</h1>
<div style="margin:0 0 18px;padding:16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0">
  <div style="font-size:13px;color:#047857">ยอดเงินรวม</div>
  <div style="font-size:26px;font-weight:700;color:#065f46">฿${total}</div>
  <div style="font-size:13px;color:#047857">${escapeHtml(String(d.product ?? "หญ้าสดสับ"))} ${tons.format(Number(d.net_weight_tons))} ตัน × ฿${money.format(Number(d.price_per_ton))}/ตัน</div>
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
${row("วันที่ส่งมอบ", escapeHtml(date))}
${row("ลูกค้า", escapeHtml(String(d.customer_name)))}
${row("ทะเบียนรถ", escapeHtml(String(d.truck_plate || "-")))}
${row("สินค้า", `<strong>${escapeHtml(String(d.product ?? "หญ้าสดสับ"))}</strong>`)}
${row("ต้นทาง", escapeHtml(`${plant.data ? `${plant.data.name} (${plant.data.code})` : "-"} · ${sub.data?.name ?? "-"}`))}
${row("ในใบส่งของ", escapeHtml(`${plant.data?.dn_label || plant.data?.name || "-"} · Source: ${plant.data?.source || "-"}`))}
${row("สถานะ PO", `<span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:600;${STATUS_COLOR[status] ?? ""}">${escapeHtml(status)}</span>`)}
${row("เลขที่ PO", escapeHtml(String(d.po_number || "-")))}
${row("ใบชั่งน้ำหนัก", fileLink(d.weighbridge_ticket_url as string | null, "เปิดรูปใบชั่ง"))}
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
    subject: `[GCB] ส่งมอบใหม่ ${d.dn_number} · ${d.customer_name} · ${d.product ?? "หญ้าสดสับ"} · ฿${total} · ${status}`,
    html: emailLayout(`ส่งมอบ ${d.dn_number}`, body),
    text: `ส่งมอบใหม่ ${d.dn_number}\nลูกค้า: ${d.customer_name}\nยอดเงิน: ฿${total}\nสถานะ PO: ${status}\nอัปเดต PO: ${link(`/deliveries?po=${d.id}`)}`,
  });

  if (!result.ok) await admin.from("deliveries").update({ admin_notified_at: null }).eq("id", id);
  return result;
}
