"use client";

/* eslint-disable @next/next/no-img-element -- signature images come from Supabase Storage */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PenLine, Plus, Upload } from "lucide-react";
import { saveDnSigner, type DnSignerInput } from "@/app/(app)/settings/dn-signer-actions";
import { Card } from "@/components/ui/card";
import { Button, Field, FormError, inputClass } from "@/components/ui/form";
import { signatureText, type DnSigner } from "@/lib/dn-signers";
import { uploadEvidence } from "@/lib/storage";

const toInput = (s?: DnSigner): DnSignerInput => ({
  id: s?.id,
  account: s?.account ?? "",
  name_th: s?.nameTh ?? "",
  position: s?.position ?? "",
  signature_url: s?.signatureUrl ?? null,
  active: s?.active ?? true,
});

/** ผู้ลงนามอิเล็กทรอนิกส์ในใบส่งสินค้า (step 24) */
export function DnSignerManager({ signers, managed, canEdit }: { signers: DnSigner[]; managed: boolean; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <PenLine className="size-4 text-emerald-700" aria-hidden /> ผู้ลงนามใบส่งสินค้า (ลายเซ็นอิเล็กทรอนิกส์)
        </span>
      }
      description="เลือกผู้ลงนามได้ที่หน้าใบส่งสินค้า (ปุ่ม PDF) ชื่อในวงเล็บจะพิมพ์ใต้ลายเซ็น · อัปโหลดรูปลายเซ็น (PNG พื้นหลังใส) ได้ ถ้าไม่มีรูปจะใช้ลายมือพิมพ์แทน"
    >
      {!managed ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">ยังไม่ได้รัน SQL ขั้นที่ 24 (step24.sql) ใน Supabase</p>
      ) : (
        <div className="space-y-4">
          {signers.map((s) => (
            <SignerRow key={s.id} signer={s} canEdit={canEdit} />
          ))}
          {canEdit &&
            (adding ? (
              <SignerRow canEdit onDone={() => setAdding(false)} />
            ) : (
              <Button type="button" variant="secondary" onClick={() => setAdding(true)}>
                <Plus className="size-4" aria-hidden /> เพิ่มผู้ลงนาม
              </Button>
            ))}
        </div>
      )}
    </Card>
  );
}

function SignerRow({ signer, canEdit, onDone }: { signer?: DnSigner; canEdit: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<DnSignerInput>(toInput(signer));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return setError("รองรับไฟล์ PNG, JPG หรือ WEBP");
    if (file.size > 2 * 1024 * 1024) return setError("รูปลายเซ็นต้องไม่เกิน 2 MB");
    setUploading(true);
    try {
      const url = await uploadEvidence(file, "signatures");
      setV((s) => ({ ...s, signature_url: url }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ");
    } finally {
      setUploading(false);
    }
  }

  function save() {
    setError(null);
    setSaved(false);
    start(async () => {
      const r = await saveDnSigner(v);
      if (!r.ok) return setError(r.error);
      setSaved(true);
      onDone?.();
      router.refresh();
    });
  }

  return (
    <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[1fr_220px]">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="บัญชี" htmlFor={`sg-acc-${signer?.id ?? "new"}`}>
            <input id={`sg-acc-${signer?.id ?? "new"}`} value={v.account} disabled={!canEdit} onChange={(e) => setV((s) => ({ ...s, account: e.target.value }))} className={inputClass} placeholder="เช่น ชื่อ-นามสกุล ภาษาอังกฤษ หรืออีเมล" />
          </Field>
          <Field label="ชื่อใต้ลายเซ็น (ในวงเล็บ)" htmlFor={`sg-th-${signer?.id ?? "new"}`}>
            <input id={`sg-th-${signer?.id ?? "new"}`} value={v.name_th} disabled={!canEdit} onChange={(e) => setV((s) => ({ ...s, name_th: e.target.value }))} className={inputClass} placeholder="เช่น นาย สมชาย ใจดี" />
          </Field>
          <Field label="ตำแหน่ง (ไม่บังคับ)" htmlFor={`sg-pos-${signer?.id ?? "new"}`}>
            <input id={`sg-pos-${signer?.id ?? "new"}`} value={v.position} disabled={!canEdit} onChange={(e) => setV((s) => ({ ...s, position: e.target.value }))} className={inputClass} />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
            <input type="checkbox" checked={v.active} disabled={!canEdit} onChange={(e) => setV((s) => ({ ...s, active: e.target.checked }))} className="size-4 accent-emerald-700" />
            เปิดให้เลือกในใบส่งสินค้า
          </label>
        </div>
        <FormError message={error} />
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={save} pending={pending} disabled={uploading}>
              บันทึก
            </Button>
            {onDone && (
              <Button type="button" variant="ghost" onClick={onDone}>
                ยกเลิก
              </Button>
            )}
            {saved && <span className="text-sm text-emerald-700">บันทึกแล้ว</span>}
          </div>
        )}
      </div>
      <div className="space-y-2 text-center">
        <div className="grid h-24 place-items-center rounded-lg border border-dashed border-slate-300 bg-white px-2">
          {v.signature_url ? (
            <img src={v.signature_url} alt={`ลายเซ็น ${v.name_th}`} className="max-h-20 max-w-full object-contain" />
          ) : (
            <span className="dn-signature text-3xl text-[#1f3a5f]">{signatureText({ nameTh: v.name_th, account: v.account }) || "ลายเซ็น"}</span>
          )}
        </div>
        <p className="text-sm text-slate-700">({v.name_th || "ชื่อ"})</p>
        {canEdit && (
          <div className="flex justify-center gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1 font-medium text-emerald-700 hover:underline">
              <Upload className="size-3.5" aria-hidden /> {uploading ? "กำลังอัปโหลด…" : "อัปโหลดรูปลายเซ็น"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            {v.signature_url && (
              <button type="button" onClick={() => setV((s) => ({ ...s, signature_url: null }))} className="text-slate-500 hover:text-rose-600">
                เอารูปออก
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
