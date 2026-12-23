import { loadDeliveryPlots } from "@/lib/delivery-email";
import { flexRow, lineConfig, pushLine, type LineMessage, type LineResult } from "@/lib/line";
import { createAdminClient } from "@/lib/supabase/admin";

const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tons = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export interface LineLink {
  groupId: string | null;
  groupName: string | null;
  linkedAt: string | null;
  linkCode: string | null;
  linkCodeExpiresAt: string | null;
  /** false = the step-13 SQL has not been run yet */
  ready: boolean;
  /** Daily task summary on (step 17); null = step-17 SQL not run yet */
  taskReminders: boolean | null;
  /** step 61: also post sales / task reports; null = step-61 SQL not run yet (treated as off) */
  notifySales: boolean | null;
  notifyReports: boolean | null;
}

/** Reads the linked LINE group with the service key. */
export async function loadLineLink(): Promise<LineLink> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("line_settings").select("*").eq("id", 1).maybeSingle();
  if (error || !data)
    return { groupId: null, groupName: null, linkedAt: null, linkCode: null, linkCodeExpiresAt: null, ready: false, taskReminders: null, notifySales: null, notifyReports: null };
  return {
    groupId: data.group_id ?? null,
    groupName: data.group_name ?? null,
    linkedAt: data.linked_at ?? null,
    linkCode: data.link_code ?? null,
    linkCodeExpiresAt: data.link_code_expires_at ?? null,
    ready: true,
    taskReminders: "task_reminders" in data ? Boolean(data.task_reminders) : null,
    notifySales: "notify_sales" in data ? Boolean(data.notify_sales) : null,
    notifyReports: "notify_reports" in data ? Boolean(data.notify_reports) : null,
  };
}

export type LineNotifyResult = LineResult | { ok: false; error: string; skipped: true } | { ok: true; alreadySent: true };

function thaiShortDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y + 543}`;
}

/** Builds the "new sale" Flex message. */
export function deliveryLineMessage(input: {
  dnNumber: string;
  customerName: string;
  customerCode: string | null;
  phone: string;
  product: string;
  weightTons: number;
  pricePerTon: number;
  totalAmount: number;
  deliveryDate: string;
  origin: string;
  createdBy: string;
  dnUrl: string | null;
}): LineMessage {
  const weight = tons.format(input.weightTons);
  const total = money.format(input.totalAmount);
  const date = thaiShortDate(input.deliveryDate);
  const customer = input.customerCode ? `${input.customerName} (${input.customerCode})` : input.customerName;

  return {
    type: "flex",
    altText: `ขายใหม่ ${input.customerName} · ${weight} ตัน · ฿${total} · ${date}`.slice(0, 400),
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#047857",
        paddingAll: "16px",
        contents: [
          { type: "text", text: "GCB Plantation · ขายใหม่", color: "#d1fae5", size: "sm" },
          { type: "text", text: input.dnNumber, color: "#ffffff", size: "lg", weight: "bold" },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        contents: [
          flexRow("ลูกค้า", customer, { big: true, color: "#065f46" }),
          flexRow("เบอร์โทร", input.phone || "-"),
          flexRow("จำนวน", `${weight} ตัน`, { big: true, color: "#065f46" }),
          flexRow("สินค้า", `${input.product} × ฿${money.format(input.pricePerTon)}/ตัน`),
          flexRow("จำนวนเงิน", `฿${total}`, { big: true, color: "#065f46" }),
          flexRow("วันที่ส่ง", date),
          { type: "separator", margin: "md" },
          flexRow("ต้นทาง", input.origin),
          flexRow("บันทึกโดย", input.createdBy || "-"),
        ],
      },
      ...(input.dnUrl
        ? {
            footer: {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "button",
                  style: "primary",
                  color: "#047857",
                  height: "sm",
                  action: { type: "uri", label: "เปิดใบส่งสินค้า", uri: input.dnUrl },
                },
              ],
            },
          }
        : {}),
    },
  };
}

/** Pushes the "new sale" message to the linked LINE group, once per delivery. */
export async function notifyDeliveryLine(id: string, baseUrl: string): Promise<LineNotifyResult> {
  const cfg = lineConfig();
  if (!cfg.hasToken) return { ok: false, skipped: true, error: "" };

  const link = await loadLineLink();
  if (!link.ready || !link.groupId || !link.notifySales) return { ok: false, skipped: true, error: "" };

  const admin = createAdminClient();
  const { data: d } = await admin.from("deliveries").select("*").eq("id", id).maybeSingle();
  if (!d) return { ok: false, error: "ไม่พบรายการส่งมอบ" };
  if (d.line_notified_at) return { ok: true, alreadySent: true };

  // Claim first so two quick calls cannot post twice.
  const { data: claimed } = await admin
    .from("deliveries")
    .update({ line_notified_at: new Date().toISOString() })
    .eq("id", id)
    .is("line_notified_at", null)
    .select("id");
  if (!claimed?.length) return { ok: true, alreadySent: true };

  const [plant, sub, creator, customer] = await Promise.all([
    admin.from("plants").select("*").eq("id", d.plant_id).maybeSingle<{ name: string; dn_label?: string | null; source?: string | null }>(),
    admin.from("sub_plots").select("name").eq("id", d.sub_plot_id).maybeSingle<{ name: string }>(),
    d.created_by
      ? admin.from("profiles").select("full_name").eq("id", d.created_by).maybeSingle<{ full_name: string }>()
      : Promise.resolve({ data: null }),
    d.customer_id
      ? admin.from("customers").select("code, phone").eq("id", d.customer_id).maybeSingle<{ code: string; phone: string | null }>()
      : Promise.resolve({ data: null }),
  ]);

  const plots = await loadDeliveryPlots(admin, String(d.id), d.sub_plot_id as string, sub.data?.name ?? "", Number(d.net_weight_tons));
  const tonFmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 3 });
  const plotText = plots.length > 1 ? plots.map((p) => `${p.name} ${tonFmt.format(p.tons)} ตัน`).join(", ") : plots[0]?.name;
  const origin = [plant.data?.source || plant.data?.name, plotText].filter(Boolean).join(" · ");
  const message = deliveryLineMessage({
    dnNumber: String(d.dn_number),
    customerName: String(d.customer_name),
    customerCode: customer.data?.code ?? null,
    phone: customer.data?.phone?.trim() || "",
    product: String(d.product ?? "หญ้าสดสับ"),
    weightTons: Number(d.net_weight_tons),
    pricePerTon: Number(d.price_per_ton),
    totalAmount: Number(d.total_amount),
    deliveryDate: String(d.delivery_date),
    origin: origin || "-",
    createdBy: creator.data?.full_name || "",
    // LINE buttons need an https link
    dnUrl: baseUrl.startsWith("https://") ? `${baseUrl}/dn/${d.id}` : null,
  });

  const result = await pushLine(link.groupId, [message]);
  if (!result.ok) await admin.from("deliveries").update({ line_notified_at: null }).eq("id", id);
  return result;
}
