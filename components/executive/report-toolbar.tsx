"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { ExportButtons } from "@/components/executive/export-buttons";

/** Screen-only toolbar above the A4 sheet. */
export function ReportToolbar({ backHref, pdfHref, pngHref, fileBase, autoPrint, children }: { backHref: string; pdfHref: string; pngHref: string; fileBase: string; autoPrint: boolean; children?: ReactNode }) {
  useEffect(() => {
    if (!autoPrint) return;
    document.fonts.ready.then(() => setTimeout(() => window.print(), 300));
  }, [autoPrint]);

  const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold shadow-sm transition disabled:opacity-60";
  return (
    <div className="no-print sticky top-0 z-30 border-b border-[#DCE5E1] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-2 px-4 py-2.5">
        <Link href={backHref} className="inline-flex items-center gap-1 text-sm font-semibold text-[#16805B] hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> กลับหน้าภาพรวม
        </Link>
        <span className="text-sm text-slate-500">ตัวอย่างก่อนพิมพ์ · A4 แนวนอน 1 หน้า</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {children}
          <button type="button" onClick={() => window.print()} className={`${btn} bg-white text-[#064E3B] ring-1 ring-[#DCE5E1] hover:bg-emerald-50`}>
            <Printer className="size-4" aria-hidden /> พิมพ์
          </button>
          <ExportButtons pdfHref={pdfHref} pngHref={pngHref} fileBase={fileBase} />
        </div>
      </div>
    </div>
  );
}

/** Scales the 297 mm sheet down to fit narrow screens (screen only; print uses the real size). */
export function FitSheet({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => {
      const w = ref.current?.parentElement?.clientWidth ?? window.innerWidth;
      setZoom(Math.min(1, (w - 16) / 1123));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <div ref={ref} className="report-zoom mx-auto w-fit" style={{ zoom }}>
      {children}
    </div>
  );
}
