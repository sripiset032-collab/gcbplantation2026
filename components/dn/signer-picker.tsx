"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PenLine } from "lucide-react";
import { setDnSigner } from "@/app/(app)/deliveries/actions";

/** Step 24: เลือกผู้ลงนามอิเล็กทรอนิกส์ (ผู้ส่งสินค้า) — ไม่พิมพ์ลงใน PDF */
export function SignerPicker({
  deliveryId,
  signers,
  current,
  canSign,
}: {
  deliveryId: string;
  signers: { id: string; label: string }[];
  current: string | null;
  canSign: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!signers.length) return null;

  function choose(id: string) {
    const prev = value;
    setValue(id);
    setError(null);
    start(async () => {
      const r = await setDnSigner(deliveryId, id || null);
      if (!r.ok) {
        setValue(prev);
        setError(r.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mx-auto mb-4 w-full max-w-[210mm] px-4 sm:px-0 print:hidden">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-3 shadow-sm">
        <PenLine className="size-4 text-emerald-700" aria-hidden />
        <label htmlFor="dn-signer" className="text-sm font-medium text-slate-700">
          ลงนามอิเล็กทรอนิกส์ (ผู้ส่งสินค้า)
        </label>
        <select
          id="dn-signer"
          value={value}
          disabled={!canSign || pending}
          onChange={(e) => choose(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:max-w-80"
        >
          <option value="">ไม่ลงนาม (เซ็นด้วยมือ)</option>
          {signers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {pending && <LoaderCircle className="size-4 animate-spin text-slate-400" aria-hidden />}
        {!canSign && <span className="text-xs text-slate-500">เฉพาะ PM / Plantation staff / ฝ่ายบัญชี</span>}
        {error && <p className="w-full text-sm text-rose-700">{error}</p>}
      </div>
    </div>
  );
}
