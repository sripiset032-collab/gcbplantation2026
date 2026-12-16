"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FileDown, ImageDown, Loader2, Printer } from "lucide-react";

/** Screen-only toolbar above the A4 sheet. */
export function ReportToolbar({ backHref, pdfHref, pngHref, fileBase, autoPrint, children }: { backHref: string; pdfHref: string; pngHref: string; fileBase: string; autoPrint: boolean; children?: ReactNode }) {
  const [busy, setBusy] = useState<"" | "pdf" | "png">("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!autoPrint) return;
    document.fonts.ready.then(() => setTimeout(() => window.print(), 300));
  }, [autoPrint]);

  async function download(kind: "pdf" | "png") {
    if (busy) return;
    setBusy(kind);
    setError("");
    try {
      const res = await fetch(kind === "pdf" ? pdfHref : pngHref, { cache: "no-store" });
      if (!res.ok) throw new Error(`${res.status} ${(await res.text().catch(() => "")).slice(0, 120)}`);
      const blob = await res.blob();
      const file = new File([blob], `${fileBase}.${kind}`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
        await navigator.share({ files: [file], title: fileBase }).catch(() => undefined);
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (e) {
      setError(`สร้างไฟล์ไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy("");
    }
  }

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
          <button type="button" onClick={() => download("pdf")} disabled={!!busy} className={`${btn} bg-[#064E3B] text-white hover:bg-[#0A5E46]`}>
            {busy === "pdf" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileDown className="size-4" aria-hidden />} ดาวน์โหลด PDF
          </button>
          <button type="button" onClick={() => download("png")} disabled={!!busy} className={`${btn} bg-[#D4AF37] text-[#123D32] hover:bg-[#E2C25A]`}>
            {busy === "png" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImageDown className="size-4" aria-hidden />} PNG (ส่ง LINE)
          </button>
        </div>
        {error && <p className="w-full text-right text-xs text-red-600">{error}</p>}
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
