"use client";

import { useEffect } from "react";
import { ArrowLeft, FileDown } from "lucide-react";

export function PrintToolbar({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
    if (new URLSearchParams(window.location.search).get("print") !== "1") return;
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
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-emerald-800"
        >
          <FileDown className="size-4" aria-hidden /> ดาวน์โหลด PDF / พิมพ์
        </button>
        <p className="text-xs text-slate-500">เลือกเครื่องพิมพ์เป็น &ldquo;บันทึกเป็น PDF&rdquo; (Save as PDF)</p>
      </div>
    </div>
  );
}
