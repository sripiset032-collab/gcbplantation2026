/**
 * "Save as PDF" that also works where window.print() does nothing,
 * e.g. the app installed on the iPhone home screen (standalone PWA).
 *
 * The page is loaded again in a hidden 794px-wide iframe (= A4 width, so the
 * desktop/A4 layout is used), each sheet is drawn by the browser itself into
 * an image (Thai vowels and tone marks stay correct), and the images are put
 * on A4 pages with jsPDF. The iframe sends the finished PDF back with postMessage.
 */

const MSG = "gcb-pdf";
const A4_W = 210;
const A4_H = 297;
const FRAME_W = 794; // 210mm at 96dpi
const TRANSPARENT = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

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

/** Rejects if `p` takes longer than `ms` (Safari can leave an image load hanging forever). */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} ใช้เวลานานเกินไป`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/**
 * Phone photos (weighbridge ticket, delivery photo, slip) are several MB each.
 * Inlining them at full size makes Safari choke, so shrink every image to at most
 * 1400px and swap it in as a small data URL before drawing the page.
 */
async function shrinkImages(root: ParentNode) {
  const MAX = 1400;
  await Promise.all(
    [...root.querySelectorAll("img")].map(async (img) => {
      const src = img.currentSrc || img.src;
      if (!src || src.startsWith("data:")) return;
      try {
        const res = await withTimeout(fetch(src, { mode: "cors", credentials: "omit" }), 20_000, "รูป");
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bmp.width * k));
        c.height = Math.max(1, Math.round(bmp.height * k));
        const ctx = c.getContext("2d");
        if (!ctx) return;
        const png = blob.type === "image/png" || blob.type === "image/svg+xml"; // signatures keep transparency
        if (!png) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, c.width, c.height);
        }
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close?.();
        img.removeAttribute("srcset");
        img.removeAttribute("loading");
        img.src = png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.82);
        await img.decode().catch(() => undefined);
      } catch {
        // could not read it: leave a blank instead of hanging
        img.removeAttribute("srcset");
        img.src = TRANSPARENT;
      }
    }),
  );
}

/** Runs inside the iframe: turns every element matching `selector` into A4 pages. */
export async function captureSheetsToPdf(selector: string): Promise<Blob> {
  const [{ toCanvas, getFontEmbedCSS }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  await withTimeout(document.fonts?.ready ?? Promise.resolve(), 15_000, "ฟอนต์").catch(() => undefined);
  const sheets = [...document.querySelectorAll<HTMLElement>(selector)];
  if (!sheets.length) throw new Error("ไม่พบเอกสารในหน้านี้");
  await shrinkImages(document);

  // Fonts are the same on every sheet: embed them once, not once per sheet.
  const fontEmbedCSS = await withTimeout(getFontEmbedCSS(document.body), 30_000, "ฟอนต์").catch(() => "");
  const opts = {
    pixelRatio: 2,
    backgroundColor: "#ffffff",
    imagePlaceholder: TRANSPARENT,
    fontEmbedCSS,
    style: { margin: "0", boxShadow: "none" },
  };

  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  let first = true;
  for (const el of sheets) {
    const canvas = await withTimeout(toCanvas(el, opts), 45_000, "การวาดหน้าเอกสาร");
    const pageH = Math.floor((canvas.width * A4_H) / A4_W);
    for (let y = 0; y < canvas.height; y += pageH) {
      const h = Math.min(pageH, canvas.height - y);
      if (y > 0 && h < pageH * 0.03) break; // rounding sliver
      const part = document.createElement("canvas");
      part.width = canvas.width;
      part.height = h;
      const ctx = part.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, part.width, h);
      ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
      if (!first) pdf.addPage();
      first = false;
      pdf.addImage(part.toDataURL("image/jpeg", 0.88), "JPEG", 0, 0, A4_W, (h * A4_W) / canvas.width);
      part.width = part.height = 0; // free memory early (iPhone canvas limit)
    }
    canvas.width = canvas.height = 0;
  }
  return pdf.output("blob");
}

/** Call once in the page (client side). Does the capture when opened as `?pdf=1` inside our iframe. */
export function runPdfAgentIfRequested(selector: string): boolean {
  if (new URLSearchParams(window.location.search).get("pdf") !== "1" || window.parent === window) return false;
  captureSheetsToPdf(selector)
    .then((blob) => window.parent.postMessage({ type: MSG, blob }, window.location.origin))
    .catch((e: unknown) => window.parent.postMessage({ type: MSG, error: e instanceof Error ? e.message : String(e) }, window.location.origin));
  return true;
}

/** Runs in the visible page: builds the PDF of the current page via a hidden iframe. */
export function buildPdfOfThisPage(): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("print");
    url.searchParams.set("pdf", "1");
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: `${FRAME_W}px`, height: "1123px", border: "0", opacity: "0", pointerEvents: "none" });
    const done = (fn: () => void) => {
      window.removeEventListener("message", onMsg);
      clearTimeout(timer);
      frame.remove();
      fn();
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.contentWindow || e.data?.type !== MSG) return;
      if (e.data.blob instanceof Blob) done(() => resolve(e.data.blob));
      else done(() => reject(new Error(e.data.error || "สร้าง PDF ไม่สำเร็จ")));
    };
    const timer = setTimeout(() => done(() => reject(new Error("ใช้เวลานานเกินไป ลองใหม่อีกครั้ง"))), 60_000);
    window.addEventListener("message", onMsg);
    frame.src = url.toString();
    document.body.appendChild(frame);
  });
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
