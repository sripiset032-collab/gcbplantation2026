"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { saveDeliveryEvidence } from "@/app/(app)/activities/work-area-actions";
import { compressImage } from "@/lib/image-compression";
import { uploadEvidence } from "@/lib/storage";
import type { ActivityEntry, EvidenceStage } from "@/lib/activities";

const STAGES: { key: Exclude<EvidenceStage, "doc">; label: string }[] = [
  { key: "before", label: "ก่อนตัด" },
  { key: "during", label: "ระหว่างตัด" },
  { key: "after", label: "หลังตัด" },
];

/**
 * Step 48: attach photos of the cut to a harvest row that came from a delivery.
 * Photos upload as soon as they are picked (camera or gallery) — no GPS needed.
 */
export function DeliveryPhotoButton({ entry }: { entry: ActivityEntry }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<{ stage: EvidenceStage; url: string }[] | null>(null);
  if (!entry.deliveryId) return null;
  const deliveryId = entry.deliveryId;
  const evidence = local ?? entry.details?.evidence ?? [];

  async function save(next: { stage: EvidenceStage; url: string }[]) {
    const res = await saveDeliveryEvidence(deliveryId, next);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setLocal(next);
    router.refresh();
    return true;
  }

  async function add(stage: EvidenceStage, files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].slice(0, Math.max(0, 20 - evidence.length));
    if (!list.length) {
      setError("แนบรูปได้ไม่เกิน 20 รูป");
      return;
    }
    try {
      const uploaded: { stage: EvidenceStage; url: string }[] = [];
      for (let i = 0; i < list.length; i++) {
        setBusy(`กำลังอัปโหลดรูป ${i + 1}/${list.length}…`);
        const f = list[i];
        const file = await compressImage(f);
        uploaded.push({ stage, url: await uploadEvidence(file, "activities") });
      }
      setBusy("กำลังบันทึก…");
      await save([...evidence, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function remove(url: string) {
    setError(null);
    setBusy("กำลังลบ…");
    await save(evidence.filter((e) => e.url !== url));
    setBusy(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-medium whitespace-nowrap text-emerald-800 hover:bg-emerald-100"
      >
        <Camera className="size-3.5" aria-hidden />
        {evidence.length ? `รูปการตัด ${evidence.length} รูป` : "แนบรูปการตัด"}
      </button>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title={`รูปการตัด · ${entry.taskName}`} size="lg">
        <div className="space-y-3">
          <p className="text-xs text-slate-500">ถ่ายรูปหรือเลือกจากคลังรูปในเครื่องได้ ไม่ต้องอยู่ที่แปลง · รูปจะใช้ในรายงานและรายละเอียดกิจกรรม</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {STAGES.map((st) => (
              <div key={st.key} className="space-y-2 rounded-lg bg-slate-50 p-2">
                <p className="text-xs font-medium text-slate-700">{st.label}</p>
                <div className="flex flex-wrap gap-1.5">
                  {evidence
                    .filter((e) => e.stage === st.key)
                    .map((e) => (
                      <span key={e.url} className="relative">
                        <a href={e.url} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={e.url} alt={st.label} className="size-16 rounded-md border border-slate-200 object-cover" />
                        </a>
                        <button
                          type="button"
                          aria-label="ลบรูป"
                          disabled={Boolean(busy)}
                          onClick={() => remove(e.url)}
                          className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-rose-600 shadow ring-1 ring-slate-200"
                        >
                          <Trash2 className="size-3" aria-hidden />
                        </button>
                      </span>
                    ))}
                </div>
                <label className="flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white text-xs font-medium text-slate-600 hover:border-emerald-500">
                  <Camera className="size-4" aria-hidden /> ถ่าย/เลือกรูป
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    disabled={Boolean(busy)}
                    className="sr-only"
                    onChange={(e) => {
                      void add(st.key, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
          {busy && (
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> {busy}
            </p>
          )}
          {error && <p className="text-sm text-rose-700">{error}</p>}
        </div>
      </Modal>
    </>
  );
}
