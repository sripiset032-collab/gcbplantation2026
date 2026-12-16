"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { MapPin, Pencil, Phone, Plus, Search, Trash2, UsersRound } from "lucide-react";
import { deleteCustomer } from "@/app/(app)/customers/actions";
import { CustomerForm, customerToInput, nextCustomerCode } from "@/components/customers/customer-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, inputClass } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import type { Customer } from "@/lib/customers";
import { formatBahtExact, formatNumber, formatThaiShortDate } from "@/lib/format";

export type CustomerRow = Customer & { stats: { trips: number; tons: number; amount: number; last: string } | null };

const tons = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

export function CustomerManager({
  customers,
  canDelete,
  ready,
  canAdd = true,
  canEdit = true,
}: {
  customers: CustomerRow[];
  canDelete: boolean;
  ready: boolean;
  /** step 43: เพิ่มลูกค้า = PM / Plantation staff · แก้ไข = PM */
  canAdd?: boolean;
  canEdit?: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CustomerRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<CustomerRow | null>(null);
  const nextCode = nextCustomerCode(customers);
  const [focusId, setFocusId] = useState<string | null>(null);
  // Step 24: /customers?focus=<id> (from the delivery list) highlights that customer
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("focus");
    if (!f) return;
    setFocusId(f);
    setTimeout(() => document.getElementById(`cus-${f}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 200);
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => [c.code, c.name, c.phone ?? "", c.tax_id ?? "", ...c.branches.map((b) => `${b.name} ${b.address}`)].some((v) => v.toLowerCase().includes(q)));
  }, [customers, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">จัดการลูกค้า</h1>
          <p className="mt-1 text-sm text-slate-500">ทะเบียนลูกค้า รหัส C001, C002… ใช้เลือกในฟอร์มส่งมอบและพิมพ์ในใบส่งสินค้า</p>
        </div>
        {canAdd && (
        <Button type="button" onClick={() => setEditing("new")} className="w-full sm:w-auto">
          <Plus className="size-4" aria-hidden /> เพิ่มลูกค้า
        </Button>
        )}
      </div>

      {!ready && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          ยังไม่ได้รันไฟล์ SQL ขั้นที่ 9 ใน Supabase หน้านี้จะใช้งานได้หลังรัน SQL แล้ว
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-4">
          <label className="relative block">
            <span className="sr-only">ค้นหาลูกค้า</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหารหัส ชื่อ เบอร์โทร หรือเลขผู้เสียภาษี" className={`${inputClass} pl-9`} />
          </label>
        </div>
        {shown.length === 0 ? (
          <p className="flex flex-col items-center gap-2 p-10 text-center text-sm text-slate-500">
            <UsersRound className="size-8 text-slate-300" aria-hidden />
            {customers.length === 0 ? "ยังไม่มีลูกค้า กด เพิ่มลูกค้า เพื่อเริ่มต้น" : "ไม่พบลูกค้าที่ค้นหา"}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((c) => (
              <li key={c.id} id={`cus-${c.id}`} className={clsx("flex flex-wrap items-start justify-between gap-3 p-4", focusId === c.id && "bg-amber-50 ring-2 ring-amber-300 ring-inset")}>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 ring-inset">{c.code}</span>
                    <span className="font-medium text-slate-900">{c.name}</span>
                    {c.payment_terms_days !== null && <span className="text-xs text-slate-500">เครดิต {c.payment_terms_days} วัน</span>}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                    {c.phone && (
                      <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 hover:text-emerald-700">
                        <Phone className="size-3.5" aria-hidden /> {c.phone}
                      </a>
                    )}

                    {c.tax_id && <span>เลขผู้เสียภาษี {c.tax_id}</span>}
                    {c.notes && <span>· {c.notes}</span>}
                  </p>
                  {c.branches.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                      {c.branches.map((b) => (
                        <li key={b.no} className="flex min-w-0 items-start gap-1">
                          <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden />
                          <span className="min-w-0">
                            <span className="font-medium text-slate-700">{b.name}</span> · {b.address}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right text-xs text-slate-500">
                    {c.stats ? (
                      <>
                        <p className="text-sm font-semibold tabular-nums text-slate-900">{formatBahtExact(c.stats.amount)}</p>
                        <Link href={`/deliveries?customer=${c.id}`} className="block font-medium text-emerald-700 underline decoration-dashed underline-offset-4 hover:text-emerald-900">
                          {formatNumber(c.stats.trips)} เที่ยว · {tons.format(c.stats.tons)} ตัน
                        </Link>
                        <p>ล่าสุด {formatThaiShortDate(c.stats.last)}</p>
                      </>
                    ) : (
                      <p>ยังไม่มีการส่งมอบ</p>
                    )}
                  </div>
                  <div className="flex gap-1">
                    {canEdit && (
                    <button type="button" onClick={() => setEditing(c)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label={`แก้ไข ${c.code}`}>
                      <Pencil className="size-4" />
                    </button>
                    )}
                    {canDelete && !c.stats && (
                      <button type="button" onClick={() => setDeleting(c)} className="grid size-8 place-items-center rounded-lg text-rose-600 hover:bg-rose-50" aria-label={`ลบ ${c.code}`}>
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "เพิ่มลูกค้า" : "แก้ไขลูกค้า"} size="lg">
        {editing !== null && (
          <CustomerForm
            key={editing === "new" ? "new" : editing.id}
            initial={customerToInput(editing === "new" ? null : editing)}
            nextCode={nextCode}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              router.refresh();
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="ลบลูกค้า"
        message={deleting && <>ต้องการลบ <strong>{deleting.code} {deleting.name}</strong> ใช่หรือไม่?</>}
        onConfirm={() => deleteCustomer(deleting?.id ?? "")}
        onDone={() => router.refresh()}
      />
    </div>
  );
}
