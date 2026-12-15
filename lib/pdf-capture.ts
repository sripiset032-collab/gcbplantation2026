/**
 * "Save as PDF" for the installed iPhone/iPad app, where window.print() does nothing.
 * The server opens the same page in headless Chrome and returns its PDF
 * (app/api/pdf/route.ts), so the file looks exactly like printing on a computer.
 */

/** true when running as an installed home-screen app (no Safari/Chrome UI). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone / iPad (iPadOS reports itself as a Mac with a touch screen). */
function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * Only the installed iPhone/iPad app can't print. Computers (even with the app
 * installed) and phones in Safari/Chrome keep the normal print dialog.
 */
export function printBlocked(): boolean {
  return typeof window !== "undefined" && isStandalone() && isIOS();
}

/** Asks the server for a PDF of the current page. */
export async function fetchPdfOfThisPage(): Promise<Blob> {
  const url = new URL(window.location.href);
  url.searchParams.delete("print");
  const path = url.pathname + url.search;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 70_000);
  try {
    const res = await fetch(`/api/pdf?path=${encodeURIComponent(path)}`, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
      throw new Error(`สร้าง PDF ไม่สำเร็จ (${res.status}${detail ? `: ${detail}` : ""})`);
    }
    const blob = await res.blob();
    if (blob.type !== "application/pdf") throw new Error("สร้าง PDF ไม่สำเร็จ (กรุณาเข้าสู่ระบบใหม่)");
    return blob;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("ใช้เวลานานเกินไป");
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/** Opens the share sheet (Save to Files / LINE / Print) or downloads the file. */
export async function shareOrDownload(blob: Blob, title: string): Promise<"shared" | "downloaded" | "cancelled" | "needs-tap"> {
  const name = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "document"}.pdf`;
  const file = new File([blob], name, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // the share sheet needs a fresh tap after the long PDF build
      if (e instanceof DOMException && e.name === "NotAllowedError") return "needs-tap";
      throw e;
    }
  }
  const href = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
  return "downloaded";
}
