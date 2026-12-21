/**
 * Step 56: HTML (email + printable PDF) and CSV files of the monthly revenue / cost summary per Plant.
 * Client-safe: no server imports, so the page preview can reuse it.
 */
import type { MonthPlant, MonthSummary } from "@/lib/monthly-summary";

const MONTH_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const thaiMonth = (m: string) => `${MONTH_LONG[Number(m.slice(5, 7)) - 1]} ${Number(m.slice(0, 4)) + 543}`;

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const num0 = (v: number) => Math.round(v).toLocaleString("th-TH");
const num2 = (v: number) => v.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const GREEN = "#1f5a2e";

export function monthSubject(s: MonthSummary): string {
  return `สรุปรายได้–ค่าใช้จ่าย ประจำเดือน${thaiMonth(s.month)} · GCB Plantation`;
}

const change = (now: number, prev: number) => {
  if (!prev) return "";
  const pct = ((now - prev) / Math.abs(prev)) * 100;
  const up = pct >= 0;
  return ` <span style="color:${up ? "#047857" : "#b91c1c"}">${up ? "▲" : "▼"} ${Math.abs(pct).toFixed(0)}%</span>`;
};

const sec = (title: string, body: string) =>
  `<div style="padding:14px 0 4px;border-top:1px solid #eef2f7;margin-top:10px" class="avoid"><div style="font-size:16px;font-weight:700;color:${GREEN};margin:0 0 8px">${title}</div>${body}</div>`;
const th = (v: string, right = true) => `<th style="background:#ecfdf5;padding:6px 8px;font-size:12px;color:#065f46;text-align:${right ? "right" : "left"};white-space:nowrap">${v}</th>`;
const td = (v: string, right = true, extra = "") => `<td style="padding:6px 8px;border-bottom:1px solid #eef2f7;font-size:13px;text-align:${right ? "right" : "left"};${extra}">${v}</td>`;
const table = (head: string, rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${head}</tr>${rows}</table>`;
const profitCell = (v: number) => td(num0(v), true, `color:${v < 0 ? "#b91c1c" : "#047857"};font-weight:600`);

export interface MonthRenderOptions {
  baseUrl: string;
  /** printable page / PDF: no buttons */
  print?: boolean;
}

export function monthBody(s: MonthSummary, o: MonthRenderOptions): string {
  const t = s.total;
  const tile = (label: string, value: string, sub: string, color = "#1e293b") =>
    `<td width="25%" valign="top" style="padding:3px"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px">
<div style="font-size:11px;color:#64748b">${label}</div><div style="font-size:18px;font-weight:700;margin:2px 0;color:${color}">${value}</div><div style="font-size:11px;color:#64748b">${sub}</div></div></td>`;
  const prevName = thaiMonth(s.prevMonth);
  let b = `<p style="margin:0 0 2px;font-size:17px;font-weight:700">สรุปรายได้ – ค่าใช้จ่าย ประจำเดือน${thaiMonth(s.month)}</p>
<p style="margin:0 0 12px;font-size:13px;color:#475569">1 – ${Number(s.to.slice(8))} ${thaiMonth(s.month)} · แยกตาม Plant · สำหรับฝ่ายบัญชีสรุปปิดยอด</p>`;

  b += `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${tile("รายได้ (ขาย)", `${num0(t.revenue)} ฿`, `เดือนก่อน ${num0(t.prevRevenue)}${change(t.revenue, t.prevRevenue)}`)}
${tile("ค่าใช้จ่าย", `${num0(t.expense)} ฿`, `เดือนก่อน ${num0(t.prevExpense)}${change(t.expense, t.prevExpense)}`)}
${tile("กำไรขั้นต้น", `${num0(t.profit)} ฿`, t.revenue ? `${((t.profit / t.revenue) * 100).toFixed(1)}% ของรายได้` : "—", t.profit < 0 ? "#b91c1c" : "#047857")}
${tile("ส่งหญ้า", `${num2(t.tons)} ตัน`, `${t.trips} เที่ยว${t.costPerTon !== null ? ` · ${num0(t.costPerTon)} ฿/ตัน` : ""}`)}
</tr></table>`;

  // ① per plant
  const head = th("Plant", false) + th("รายได้") + th("ค่าใช้จ่าย") + th("กำไร") + th("ตัน") + th("ต้นทุน ฿/ตัน");
  const row = (name: string, p: { revenue: number; expense: number; profit: number; tons: number; costPerTon: number | null }, bold = false) =>
    `<tr${bold ? ' style="font-weight:700;background:#f0fdf4"' : ""}>${td(name, false)}${td(num0(p.revenue))}${td(num0(p.expense))}${profitCell(p.profit)}${td(num2(p.tons))}${td(p.costPerTon === null ? "—" : num0(p.costPerTon))}</tr>`;
  b += sec(
    "① สรุปแยก Plant",
    table(head, s.plants.map((p) => row(`<b>${esc(p.name)}</b>`, p)).join("") + row("รวมทุก Plant", t, true)) +
      `<div style="font-size:12px;color:#64748b;margin-top:6px">เทียบเดือนก่อน (${esc(prevName)}): รายได้ ${num0(t.prevRevenue)} ฿ · ค่าใช้จ่าย ${num0(t.prevExpense)} ฿ · กำไร ${num0(t.prevRevenue - t.prevExpense)} ฿</div>`,
  );

  // ② each plant: categories + products
  const plantBlock = (p: MonthPlant) => {
    const cats = p.categories.length
      ? table(th("หมวดค่าใช้จ่าย", false) + th("รายการ") + th("บาท") + th("%"), p.categories
          .map((c) => `<tr>${td(esc(c.category), false)}${td(String(c.count))}${td(num0(c.amount))}${td(p.expense ? ((c.amount / p.expense) * 100).toFixed(1) : "—")}</tr>`)
          .join("") + `<tr style="font-weight:700;background:#f8fafc">${td("รวมค่าใช้จ่าย", false)}${td(String(p.categories.reduce((x, c) => x + c.count, 0)))}${td(num0(p.expense))}${td("100")}</tr>`)
      : `<div style="font-size:13px;color:#64748b">ไม่มีค่าใช้จ่ายในเดือนนี้</div>`;
    const prods = p.products.length
      ? table(th("รายได้ตามสินค้า", false) + th("ตัน") + th("บาท") + th("฿/ตัน เฉลี่ย"), p.products
          .map((r) => `<tr>${td(esc(r.product), false)}${td(num2(r.tons))}${td(num0(r.revenue))}${td(r.tons > 0 ? num0(r.revenue / r.tons) : "—")}</tr>`)
          .join(""))
      : `<div style="font-size:13px;color:#64748b">ไม่มีการขายในเดือนนี้</div>`;
    return `<div style="margin:0 0 14px" class="avoid"><div style="font-size:15px;font-weight:700;margin:0 0 6px">${esc(p.name)} <span style="font-size:12px;font-weight:400;color:#64748b">รายได้ ${num0(p.revenue)} · ค่าใช้จ่าย ${num0(p.expense)} · กำไร ${num0(p.profit)} ฿</span></div>
${prods}<div style="height:6px"></div>${cats}
<div style="font-size:12px;color:#64748b;margin-top:4px">ค่าใช้จ่ายลงแปลงย่อย ${num0(p.plotCost)} ฿ · ส่วนกลาง Plant ${num0(p.centralCost)} ฿</div></div>`;
  };
  b += sec("② รายละเอียดแต่ละ Plant", s.plants.filter((p) => p.revenue || p.expense).map(plantBlock).join("") || `<div style="font-size:13px;color:#64748b">ไม่มีรายการในเดือนนี้</div>`);

  // ③ to check before closing
  const checks = s.plants
    .filter((p) => p.unverified || p.noReceipt || p.notBilled)
    .map((p) => `<tr>${td(esc(p.name), false)}${td(p.unverified ? String(p.unverified) : "—")}${td(p.noReceipt ? String(p.noReceipt) : "—")}${td(p.notBilled ? `${p.notBilled} (${num0(p.notBilledAmount)} ฿)` : "—")}</tr>`)
    .join("");
  b += sec(
    "③ รายการที่ควรตรวจก่อนปิดยอด",
    checks
      ? table(th("Plant", false) + th("ค่าใช้จ่ายยังไม่ยืนยัน") + th("ไม่มีรูปใบเสร็จ") + th("ส่งมอบยังไม่วางบิล"), checks)
      : `<div style="font-size:13px;color:#047857">✅ ไม่มีรายการค้างตรวจ</div>`,
  );

  if (!o.print)
    b += `<div style="margin-top:14px"><a href="${esc(`${o.baseUrl}/monthly-report?month=${s.month}`)}" style="display:inline-block;margin:4px 6px 4px 0;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;background:#047857;color:#fff">เปิดสรุปในแอป</a></div>
<p style="margin:8px 0 0;font-size:11px;color:#64748b">📎 ไฟล์แนบ: สรุป PDF + รายการขาย (CSV) + รายการค่าใช้จ่าย (CSV) เปิดใน Excel ได้</p>`;
  return b;
}

const layout = (title: string, body: string) => `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Sarabun','Leelawadee UI','Tahoma',Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#047857;padding:20px 24px;color:#ffffff"><div style="font-size:20px;font-weight:700">GCB Plantation</div><div style="font-size:12px;opacity:.85">หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล</div></td></tr>
<tr><td style="padding:20px 22px">${body}</td></tr>
<tr><td style="padding:14px 24px;background:#f8fafc;color:#94a3b8;font-size:12px;text-align:center">อีเมลอัตโนมัติจากระบบ GCB Plantation · ส่งทุกวันที่ 1 ของเดือน</td></tr>
</table></td></tr></table></body></html>`;

export function monthEmailHtml(s: MonthSummary, o: MonthRenderOptions): string {
  return layout(monthSubject(s), monthBody(s, o));
}

export function monthPrintHtml(s: MonthSummary, o: MonthRenderOptions): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(monthSubject(s))}</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=block" rel="stylesheet">
<style>@page{size:A4;margin:10mm 12mm}body{margin:0;font-family:'Sarabun','Leelawadee UI',Tahoma,sans-serif;color:#1e293b;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{max-width:186mm;margin:0 auto}tr,.avoid{break-inside:avoid}</style></head>
<body><div class="sheet"><div style="background:${GREEN};color:#fff;padding:14px 18px;border-radius:12px;margin:0 0 14px"><div style="font-size:18px;font-weight:700">GCB Plantation</div><div style="font-size:11px;opacity:.85">หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล</div></div>
${monthBody(s, { ...o, print: true })}</div></body></html>`;
}

export function monthText(s: MonthSummary, baseUrl: string): string {
  const t = s.total;
  return [
    `สรุปรายได้–ค่าใช้จ่าย ประจำเดือน${thaiMonth(s.month)}`,
    ...s.plants.map((p) => `${p.name}: รายได้ ${num0(p.revenue)} · ค่าใช้จ่าย ${num0(p.expense)} · กำไร ${num0(p.profit)} บาท · ${num2(p.tons)} ตัน`),
    `รวม: รายได้ ${num0(t.revenue)} · ค่าใช้จ่าย ${num0(t.expense)} · กำไร ${num0(t.profit)} บาท`,
    `${baseUrl}/monthly-report?month=${s.month}`,
  ].join("\n");
}

// ---------------- CSV (Excel opens UTF-8 with BOM) ----------------
const c = (v: unknown) => {
  const x = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
};
const f2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const csv = (rows: unknown[][]) => "\ufeff" + rows.map((r) => r.map(c).join(",")).join("\r\n");

export function monthDeliveriesCsv(s: MonthSummary): string {
  const rows: unknown[][] = [["Plant", "วันที่ส่ง", "เลขที่ DN", "ลูกค้า", "สินค้า", "น้ำหนัก (ตัน)", "ราคา/ตัน", "ยอดเงิน (บาท)", "สถานะ PO", "เลขที่ PO"]];
  for (const p of s.plants) for (const d of p.deliveries) rows.push([p.name, d.date, d.dn, d.customer, d.product, f2(d.tons), f2(d.price), f2(d.amount), d.poStatus, d.poNumber]);
  rows.push([]);
  for (const p of s.plants) if (p.trips) rows.push([`รวม ${p.name}`, "", "", "", "", f2(p.tons), "", f2(p.revenue)]);
  rows.push(["รวมทุก Plant", "", "", "", "", f2(s.total.tons), "", f2(s.total.revenue)]);
  return csv(rows);
}

export function monthExpensesCsv(s: MonthSummary): string {
  const rows: unknown[][] = [["Plant", "วันที่", "หมวด", "รายละเอียด", "แปลง", "จำนวนเงิน (บาท)", "ยืนยันแล้ว", "มีใบเสร็จ"]];
  for (const p of s.plants) for (const e of p.expenses) rows.push([p.name, e.date, e.category, e.description, e.plot, f2(e.amount), e.verified ? "ใช่" : "ยังไม่ยืนยัน", e.receipt ? "มี" : "ไม่มี"]);
  rows.push([]);
  rows.push(["สรุปตามหมวด"]);
  for (const p of s.plants) for (const cat of p.categories) rows.push([p.name, "", cat.category, `${cat.count} รายการ`, "", f2(cat.amount)]);
  for (const p of s.plants) if (p.expense) rows.push([`รวม ${p.name}`, "", "", "", "", f2(p.expense)]);
  rows.push(["รวมทุก Plant", "", "", "", "", f2(s.total.expense)]);
  return csv(rows);
}
