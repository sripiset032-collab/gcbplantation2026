"use client";

import { useState, useSyncExternalStore } from "react";
import { FileDown, Loader2, Printer, Share2 } from "lucide-react";
import { buildPdfOfThisPage, isStandalone, shareOrDownload } from "@/lib/pdf-capture";

const noop = () => () => {};

/**
 * Green "ดาวน์โหลด PDF / พิมพ์" button.
 * - Normal browser: opens the print dialog (Save as PDF), plus a small "สร้างไฟล์ PDF" option.
 * - Installed home-screen app (iPhone): window.print() does nothing there, so it builds a PDF file
 *   and opens the share sheet (Save to Files, LINE, Print...).
 */
export function PdfButton({ title, printHint }: { title: string; printHint: string }) {
  const standalone = useSyncExternalStore(noop, isStandalone, () => false);
  const [state, setState] = useState<"idle" | "building" | "ready">("idle");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState("");

  async function share(b: Blob) {
    const r = await shareOrDownload(b, title);
    setState(r === "needs-tap" ? "ready" : "idle");
  }

  async function makePdf() {
    if (state === "building") return;
    setError("");
    try {
      if (state === "ready" && blob) return await share(blob);
      setState("building");
      const b = await buildPdfOfThisPage();
      setBlob(b);
      await share(b);
    } catch (e) {
      setState("idle");
      setError(e instanceof Error ? e.message : "สร้าง PDF ไม่สำเร็จ");
    }
  }

  const green = "inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-emerald-800 disabled:opacity-70";
  const pdfLabel =
    state === "building" ? (
      <>
        <Loader2 className="size-4 animate-spin" aria-hidden /> กำลังสร้าง PDF…
      </>
    ) : state === "ready" ? (
      <>
        <Share2 className="size-4" aria-hidden /> แตะเพื่อบันทึก / แชร์ PDF
      </>
    ) : (
      <>
        <FileDown className="size-4" aria-hidden /> ดาวน์โหลด PDF
      </>
    );

  return (
    <div className="flex flex-col items-end gap-1">
      {standalone ? (
        <button type="button" onClick={makePdf} disabled={state === "building"} className={green}>
          {pdfLabel}
        </button>
      ) : (
        <button type="button" onClick={() => window.print()} className={green}>
          <FileDown className="size-4" aria-hidden /> ดาวน์โหลด PDF / พิมพ์
        </button>
      )}
      <p className="text-right text-xs text-slate-500">
        {standalone ? "ได้ไฟล์ PDF แล้วเลือก “บันทึกไปยังไฟล์” ส่ง LINE หรือ “พิมพ์” ได้" : printHint}
      </p>
      {!standalone && (
        <button type="button" onClick={makePdf} disabled={state === "building"} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 underline disabled:opacity-60">
          {state === "building" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Printer className="size-3" aria-hidden />}
          {state === "building" ? "กำลังสร้าง PDF…" : state === "ready" ? "แตะเพื่อบันทึก / แชร์ PDF" : "หรือ สร้างเป็นไฟล์ PDF (มือถือ)"}
        </button>
      )}
      {error && <p className="text-right text-xs text-rose-600">{error}</p>}
    </div>
  );
}
