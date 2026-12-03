"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, X } from "lucide-react";

export interface LightboxImage {
  url: string;
  caption: string;
}

export function Lightbox({ image, onClose }: { image: LightboxImage | null; onClose: () => void }) {
  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [image, onClose]);

  if (!image) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.caption}
      className="fixed inset-0 z-[60] flex flex-col bg-slate-950/90 p-3 sm:p-6"
      onClick={onClose}
    >
      <div className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <p className="min-w-0 truncate">{image.caption}</p>
        <div className="flex shrink-0 items-center gap-1">
          <a
            href={image.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="grid size-10 place-items-center rounded-lg hover:bg-white/10"
            aria-label="เปิดรูปขนาดเต็มในแท็บใหม่"
          >
            <ExternalLink className="size-5" />
          </a>
          <button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-white/10" aria-label="ปิด">
            <X className="size-6" />
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center pt-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.url}
          alt={image.caption}
          onClick={(e) => e.stopPropagation()}
          className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
        />
      </div>
    </div>,
    document.body,
  );
}
