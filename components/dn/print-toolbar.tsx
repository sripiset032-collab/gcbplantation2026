"use client";

import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { PdfButton } from "@/components/print/pdf-button";
import { isStandalone, runPdfAgentIfRequested } from "@/lib/pdf-capture";

export function PrintToolbar({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
    // inside the hidden PDF iframe: build the file instead of printing
    if (runPdfAgentIfRequested(".dn-sheet")) return;
    // window.print() does nothing in the installed iPhone app; the button makes a PDF file there
    if (new URLSearchParams(window.location.search).get("print") !== "1" || isStandalone()) return;
    let cancelled = false;
    const go = () => !cancelled && window.print();
    const fonts = document.fonts?.ready ?? Promise.resolve();
    fonts.then(() => setTimeout(go, 300));
    return () => {
      cancelled = true;
    };
  }, [title]);

  return (
    <div className="mx-auto mb-4 flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4 sm:px-0 print:hidden">
      <a href="/deliveries" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> กลับไปหน้าส่งมอบ
      </a>
      <PdfButton title={title} printHint="เลือกเครื่องพิมพ์เป็น “บันทึกเป็น PDF” (Save as PDF)" />
    </div>
  );
}
