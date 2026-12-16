"use client";

import { useState } from "react";
import { FileDown, ImageDown, Loader2, Share2 } from "lucide-react";

type Kind = "pdf" | "png";
type State = { kind: Kind; phase: "building" | "ready"; file?: File } | null;

const isMobile = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Step 47c — PDF / PNG export that works on iPhone (also the installed app).
 * The server makes the file (/api/pdf). Phones then need a second tap to open the
 * share sheet (iOS only allows sharing right after a tap), so the button turns into
 * "แตะเพื่อส่ง / บันทึก". Computers download directly.
 */
export function ExportButtons({ pdfHref, pngHref, fileBase, tone = "light" }: { pdfHref: string; pngHref: string; fileBase: string; tone?: "light" | "dark" }) {
  const [st, setSt] = useState<State>(null);
  const [error, setError] = useState("");

  function save(file: File) {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function share(file: File) {
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: file.name });
        setSt(null);
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return setSt(null);
        if (e instanceof DOMException && e.name === "NotAllowedError") return setSt({ kind: file.type.includes("pdf") ? "pdf" : "png", phase: "ready", file });
      }
    }
    // no share sheet: open the file (iPhone shows it with its own share button)
    const url = URL.createObjectURL(file);
    if (!window.open(url, "_blank")) window.location.href = url;
    setSt(null);
  }

  async function run(kind: Kind) {
    setError("");
    if (st?.phase === "ready" && st.kind === kind && st.file) return share(st.file);
    if (st?.phase === "building") return;
    setSt({ kind, phase: "building" });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 75_000);
    try {
      const res = await fetch(kind === "pdf" ? pdfHref : pngHref, { cache: "no-store", signal: ctrl.signal });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !(type.includes("pdf") || type.includes("png"))) {
        const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 140);
        throw new Error(`${res.status}${detail ? ` ${detail}` : ""}`);
      }
      const blob = await res.blob();
      const file = new File([blob], `${fileBase}.${kind}`, { type: kind === "pdf" ? "application/pdf" : "image/png" });
      if (isMobile()) setSt({ kind, phase: "ready", file });
      else {
        save(file);
        setSt(null);
      }
    } catch (e) {
      setSt(null);
      const msg = e instanceof DOMException && e.name === "AbortError" ? "ใช้เวลานานเกินไป" : e instanceof Error ? e.message : String(e);
      setError(`สร้างไฟล์ไม่สำเร็จ (${msg}) · กดลองใหม่`);
    } finally {
      clearTimeout(timer);
    }
  }

  const base = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold shadow-sm transition disabled:opacity-60";
  const pdfCls = tone === "dark" ? "bg-[#D4AF37] text-[#123D32] hover:bg-[#E2C25A]" : "bg-[#0C7A55] text-white hover:bg-[#0A6A4A]";
  const pngCls = tone === "dark" ? "bg-white text-[#0C7A55] hover:bg-emerald-50" : "bg-[#D4AF37] text-[#123D32] hover:bg-[#E2C25A]";
  const label = (kind: Kind) => {
    if (st?.kind === kind && st.phase === "building")
      return (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden /> กำลังสร้าง…
        </>
      );
    if (st?.kind === kind && st.phase === "ready")
      return (
        <>
          <Share2 className="size-4" aria-hidden /> แตะเพื่อส่ง / บันทึก {kind.toUpperCase()}
        </>
      );
    return kind === "pdf" ? (
      <>
        <FileDown className="size-4" aria-hidden /> ดาวน์โหลด PDF
      </>
    ) : (
      <>
        <ImageDown className="size-4" aria-hidden /> PNG (ส่ง LINE)
      </>
    );
  };
  return (
    <>
      <button type="button" onClick={() => run("pdf")} disabled={st?.phase === "building" && st.kind === "pdf"} className={`${base} ${pdfCls} ${st?.kind === "pdf" && st.phase === "ready" ? "ring-2 ring-offset-1 ring-[#D4AF37]" : ""}`}>
        {label("pdf")}
      </button>
      <button type="button" onClick={() => run("png")} disabled={st?.phase === "building" && st.kind === "png"} className={`${base} ${pngCls} ${st?.kind === "png" && st.phase === "ready" ? "ring-2 ring-offset-1 ring-emerald-500" : ""}`}>
        {label("png")}
      </button>
      {error && <p className="w-full text-right text-xs font-medium text-red-600 [text-shadow:none]">{error}</p>}
    </>
  );
}
