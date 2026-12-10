"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button, FormActions, FormError, inputClass } from "@/components/ui/form";
import { saveTargets } from "@/app/(app)/targets/actions";
import { formatBaht } from "@/lib/format";
import type { TargetRow } from "@/lib/sales-targets";

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

type Draft = Record<string, { tons: string; price: string }>;
const key = (plantId: string, product: string) => `${plantId}|${product}`;
const num = (s: string) => {
  const v = Number(s.replace(/,/g, ""));
  return Number.isFinite(v) ? v : NaN;
};

export function TargetEditor({
  year,
  defaultMonth,
  sources,
  products,
  targets,
}: {
  year: number;
  defaultMonth: number;
  sources: { id: string; label: string }[];
  products: string[];
  targets: TargetRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(defaultMonth);
  const [toEnd, setToEnd] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = (m: number) => {
    const mk = `${year}-${String(m + 1).padStart(2, "0")}-01`;
    const d: Draft = {};
    for (const s of sources) for (const p of products) {
      const t = targets.find((x) => x.month === mk && x.plant_id === s.id && x.product === p);
      d[key(s.id, p)] = { tons: t && t.target_tons ? String(t.target_tons) : "", price: t && t.price_per_ton ? String(t.price_per_ton) : "" };
    }
    setDraft(d);
  };

  const total = useMemo(
    () =>
      Object.values(draft).reduce((a, r) => {
        const t = num(r.tons || "0");
        const p = num(r.price || "0");
        return a + (Number.isFinite(t) && Number.isFinite(p) ? t * p : 0);
      }, 0),
    [draft],
  );

  const submit = () => {
    setError(null);
    const rows: { plant_id: string; product: string; target_tons: number; price_per_ton: number }[] = [];
    for (const s of sources) for (const p of products) {
      const r = draft[key(s.id, p)] ?? { tons: "", price: "" };
      const t = num(r.tons || "0");
      const pr = num(r.price || "0");
      if (!Number.isFinite(t) || !Number.isFinite(pr) || t < 0 || pr < 0) {
        setError(`ตัวเลขของ ${s.label} · ${p} ไม่ถูกต้อง`);
        return;
      }
      rows.push({ plant_id: s.id, product: p, target_tons: t, price_per_ton: pr });
    }
    const months = toEnd ? Array.from({ length: 12 - month }, (_, i) => month + i) : [month];
    start(async () => {
      const res = await saveTargets({ year, months, rows });
      if (!res.ok) return setError(res.error);
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setMonth(defaultMonth);
          load(defaultMonth);
          setToEnd(false);
          setError(null);
          setOpen(true);
        }}
      >
        <Pencil className="size-4" aria-hidden /> ตั้ง / แก้เป้า
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`ตั้งเป้ายอดขายรายเดือน ปี ${year + 543}`} description="ใส่ตันและราคาต่อตัน ระบบคำนวณยอดเงินให้" size="lg">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1.5 text-sm font-medium text-slate-700">
              เดือน
              <select
                className={inputClass}
                value={month}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  setMonth(m);
                  load(m);
                }}
              >
                {MONTHS.map((name, i) => (
                  <option key={i} value={i}>
                    {name} {year + 543}
                  </option>
                ))}
              </select>
            </label>
            <label className="mb-2.5 inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-4 accent-emerald-700" checked={toEnd} onChange={(e) => setToEnd(e.target.checked)} />
              ใช้เป้าเดียวกันนี้ถึงเดือนธันวาคม
            </label>
          </div>

          {sources.map((s) => (
            <fieldset key={s.id} className="rounded-xl border border-slate-200 p-3">
              <legend className="px-1 text-sm font-semibold text-slate-900">แหล่ง: {s.label}</legend>
              <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2 text-xs text-slate-500">
                <span>สินค้า</span>
                <span>เป้า (ตัน)</span>
                <span>ราคา/ตัน (บาท)</span>
                <span className="w-24 text-right">ยอดเงิน</span>
                {products.map((p) => {
                  const r = draft[key(s.id, p)] ?? { tons: "", price: "" };
                  const amt = (num(r.tons || "0") || 0) * (num(r.price || "0") || 0);
                  const set = (field: "tons" | "price", v: string) =>
                    setDraft((d) => ({ ...d, [key(s.id, p)]: { ...r, [field]: v } }));
                  return (
                    <div key={p} className="contents">
                      <span className="text-sm text-slate-800">{p}</span>
                      <input className={inputClass} inputMode="decimal" placeholder="0" value={r.tons} onChange={(e) => set("tons", e.target.value)} aria-label={`${s.label} ${p} ตัน`} />
                      <input className={inputClass} inputMode="decimal" placeholder="0" value={r.price} onChange={(e) => set("price", e.target.value)} aria-label={`${s.label} ${p} ราคาต่อตัน`} />
                      <span className="w-24 text-right text-sm font-medium tabular-nums text-slate-900">{amt ? formatBaht(amt) : "—"}</span>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}

          <p className="text-right text-sm text-slate-600">
            รวมเป้าเดือนนี้ <span className="text-lg font-semibold tabular-nums text-slate-900">{formatBaht(total)}</span>
            {toEnd && <span className="text-slate-400"> × {12 - month} เดือน</span>}
          </p>
          <FormError message={error} />
          <FormActions>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>ยกเลิก</Button>
            <Button type="button" pending={pending} onClick={submit}>บันทึกเป้า</Button>
          </FormActions>
        </div>
      </Modal>
    </>
  );
}
