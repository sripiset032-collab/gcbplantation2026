"use client";

import { useEffect, useId, useState } from "react";
import { Camera, FileText, LoaderCircle, Trash2 } from "lucide-react";
import { compressImage, formatFileSize } from "@/lib/image-compression";

export interface PickedFile {
  file: File;
  originalSize: number;
}

const isPdfUrl = (url: string) => url.toLowerCase().split("?")[0].endsWith(".pdf");

/**
 * Photo / PDF picker with client-side image compression and preview.
 * `existingUrl` is the already-uploaded file; `picked` is a new local file.
 */
export function FileAttach({
  label,
  emptyText,
  allowPdf = false,
  existingUrl,
  picked,
  onPick,
  onClear,
  onBusyChange,
}: {
  label: string;
  emptyText: string;
  allowPdf?: boolean;
  existingUrl: string | null;
  picked: PickedFile | null;
  onPick: (file: PickedFile) => void;
  onClear: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!picked || picked.file.type === "application/pdf") {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(picked.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picked]);

  async function handle(file: File | undefined) {
    if (!file) return;
    if (file.type === "application/pdf") {
      onPick({ file, originalSize: file.size });
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    try {
      onPick({ file: await compressImage(file), originalSize: file.size });
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const accept = allowPdf ? "image/*,application/pdf" : "image/*";
  const shownImage = picked ? preview : existingUrl && !isPdfUrl(existingUrl) ? existingUrl : null;
  const showPdf = picked ? picked.file.type === "application/pdf" : Boolean(existingUrl && isPdfUrl(existingUrl));
  const hasFile = Boolean(picked || existingUrl);

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      {hasFile ? (
        <div className="flex items-start gap-3">
          {shownImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={shownImage} alt={label} className="size-24 rounded-lg border border-slate-200 object-cover" />
          ) : (
            <span className="grid size-24 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
              <FileText className="size-8" aria-hidden />
            </span>
          )}
          <div className="space-y-2 text-xs text-slate-500">
            {picked && picked.file.size < picked.originalSize && (
              <p>
                ลดขนาดจาก {formatFileSize(picked.originalSize)} เหลือ {formatFileSize(picked.file.size)}
              </p>
            )}
            {showPdf && <p>ไฟล์ PDF{picked ? ` (${formatFileSize(picked.file.size)})` : ""}</p>}
            {!picked && existingUrl && (
              <a href={existingUrl} target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:underline">
                เปิดไฟล์เดิม
              </a>
            )}
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                <Camera className="size-4" aria-hidden /> เปลี่ยนไฟล์
                <input type="file" accept={accept} className="sr-only" onChange={(e) => handle(e.target.files?.[0])} />
              </label>
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="size-4" aria-hidden /> เอาออก
              </button>
            </div>
          </div>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-sm text-slate-600 hover:border-emerald-400 hover:bg-emerald-50/40"
        >
          {busy ? (
            <LoaderCircle className="size-6 animate-spin text-emerald-700" aria-hidden />
          ) : (
            <Camera className="size-6 text-emerald-700" aria-hidden />
          )}
          <span className="font-medium">{busy ? "กำลังย่อขนาดรูป…" : emptyText}</span>
          <span className="text-xs text-slate-400">
            {allowPdf ? "รูปภาพ (รวมรูปแคปหน้าจอ LINE) หรือไฟล์ PDF · รูปจะถูกย่อขนาดอัตโนมัติ" : "รูปจะถูกย่อขนาดอัตโนมัติก่อนอัปโหลด"}
          </span>
          <input id={inputId} type="file" accept={accept} className="sr-only" onChange={(e) => handle(e.target.files?.[0])} />
        </label>
      )}
    </div>
  );
}
