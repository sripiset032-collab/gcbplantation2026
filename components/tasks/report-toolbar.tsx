"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { PdfButton } from "@/components/print/pdf-button";
import { printBlocked, runPdfAgentIfRequested } from "@/lib/pdf-capture";

/** Back link, day navigation and "save as PDF" for the daily report. `?print=1` opens print right away. */
export function ReportToolbar({ title, date, prev, next, today }: { title: string; date: string; prev: string; next: string; today: string }) {
  useEffect(() => {
    document.title = title;
    // inside the hidden PDF iframe: build the file instead of printing
    if (runPdfAgentIfRequested(".rp-sheet")) return;
    // window.print() does nothing in the installed iPhone app; the button makes a PDF file there
    if (new URLSearchParams(window.location.search).get("print") !== "1" || printBlocked()) return;
    let cancelled = false;
    const fonts = document.fonts?.ready ?? Promise.resolve();
    // wait for fonts and photos before opening the print dialog
    fonts
      .then(() => Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })))))
      .then(() => setTimeout(() => !cancelled && window.print(), 300));
    return () => {
      cancelled = true;
    };
  }, [title]);

  const nav = "inline-flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50";
  return (
    <div className="mx-auto mb-4 flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4 sm:px-0 print:hidden">
      <Link href="/tasks" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> กลับไปปฏิทินงาน
      </Link>
      <div className="flex items-center gap-1.5">
        <Link href={`/report/tasks?date=${prev}`} className={nav} aria-label="วันก่อนหน้า">
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <form action="/report/tasks" className="contents">
          <input type="date" name="date" defaultValue={date} max={today} aria-label="เลือกวันที่" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" onChange={(e) => e.currentTarget.form?.requestSubmit()} />
        </form>
        {date < today && (
          <Link href={`/report/tasks?date=${next}`} className={nav} aria-label="วันถัดไป">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      <PdfButton title={title} printHint="เลือกเครื่องพิมพ์เป็น “บันทึกเป็น PDF”" />
    </div>
  );
}
