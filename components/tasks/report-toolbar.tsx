"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, FileDown } from "lucide-react";

/** Back link, day navigation and "save as PDF" for the daily report. `?print=1` opens print right away. */
export function ReportToolbar({ title, date, prev, next, today }: { title: string; date: string; prev: string; next: string; today: string }) {
  useEffect(() => {
    document.title = title;
    if (new URLSearchParams(window.location.search).get("print") !== "1") return;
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
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-emerald-800"
        >
          <FileDown className="size-4" aria-hidden /> ดาวน์โหลด PDF / พิมพ์
        </button>
        <p className="text-xs text-slate-500">เลือกเครื่องพิมพ์เป็น &ldquo;บันทึกเป็น PDF&rdquo;</p>
      </div>
    </div>
  );
}
