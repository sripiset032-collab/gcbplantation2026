/** Step 28: Export รายการส่งมอบตามตัวกรองเป็น CSV (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยน) */
import type { DeliveryItem } from "@/lib/deliveries";
import type { PaymentStatus } from "@/lib/delivery-status";

type Row = DeliveryItem & { pay: PaymentStatus; paid: number };

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

export function deliveriesCsv(rows: Row[]): string {
  const head = [
    "เลขที่ DN", "วันที่ส่ง", "ลูกค้า", "สาขา", "ประเภทสินค้า", "Plant", "แปลงย่อย", "ทะเบียนรถ",
    "น้ำหนัก (ตัน)", "ราคา/ตัน", "ยอดเงิน (บาท)", "ไร่ที่ตัด", "ตัน/ไร่",
    "สถานะ PO", "เลขที่ PO", "สถานะชำระเงิน", "รับชำระแล้ว", "ค้างชำระ", "กำหนดชำระ",
  ];
  const lines = rows.map((d) =>
    [
      d.dnNumber, d.deliveryDate, d.customerName, d.customerBranch ?? "", d.product, d.plantName,
      d.plots.map((p) => (d.plots.length > 1 ? `${p.name} (${p.tonsEstimated ? "ประมาณ " : ""}${p.tons})` : p.name)).join(", "), d.truckPlate,
      n2(d.netWeightTons), n2(d.pricePerTon), n2(d.totalAmount),
      d.cutRai ?? "", d.cutRai && d.cutRai > 0 ? n2(d.netWeightTons / d.cutRai) : "",
      d.poStatus, d.poNumber ?? "", d.pay, n2(d.paid), n2(Math.max(d.totalAmount - d.paid, 0)), d.paymentDueDate ?? "",
    ].map(esc).join(","),
  );
  return [head.map(esc).join(","), ...lines].join("\r\n");
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
