import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Only these pages can be turned into a PDF. */
const ALLOWED = [
  /^\/dn\/[0-9a-f-]{36}$/i,
  /^\/report\/tasks(\?date=\d{4}-\d{2}-\d{2})?$/,
  // step 47: Daily Executive Report (A4 landscape), filters only
  /^\/reports\/daily-executive(\?[A-Za-z0-9=&%._-]*)?$/,
];

/**
 * GET /api/pdf?path=/dn/<id>
 * Opens the page in a headless Chrome on the server (signed in as the same user,
 * by passing on their cookies) and returns Chrome's "Save as PDF" of it.
 * Used by the installed iPhone app, where window.print() does nothing.
 */
export async function GET(request: NextRequest) {
  await requireSession();
  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!ALLOWED.some((re) => re.test(path))) return new Response("bad path", { status: 400 });
  const exec = path.startsWith("/reports/daily-executive");
  const png = exec && request.nextUrl.searchParams.get("format") === "png";
  const rawName = request.nextUrl.searchParams.get("name") ?? "";
  const fixedName = /^[A-Za-z0-9_-]{1,80}$/.test(rawName) ? rawName : null;

  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([import("@sparticuz/chromium"), import("puppeteer-core")]);
  const origin = request.nextUrl.origin;
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    browser = await puppeteer.launch({
      args: chromium.args,
      executablePath: process.env.CHROME_PATH || (await chromium.executablePath()),
      headless: true,
      // A4 portrait at 96 dpi; the executive report is A4 landscape (PNG at 2× for LINE / email)
      defaultViewport: exec ? { width: 1160, height: 820, deviceScaleFactor: png ? 2 : 1 } : { width: 794, height: 1123 },
    });
    await browser.setCookie(
      ...request.cookies.getAll().map((c) => ({ name: c.name, value: c.value, domain: request.nextUrl.hostname, path: "/", secure: origin.startsWith("https") })),
    );
    const page = await browser.newPage();
    if (!png) await page.emulateMediaType("print");
    const target = exec ? `${path}${path.includes("?") ? "&" : "?"}bare=1` : path;
    await page.goto(origin + target, { waitUntil: "networkidle0", timeout: 40_000 });
    if (new URL(page.url()).pathname.startsWith("/login")) throw new Error("server could not sign in as you (login page)");
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => (img.onload = img.onerror = r)))));
    });
    const title = fixedName ?? ((await page.title()) || "document");
    if (png) {
      const sheet = await page.$("#report-sheet");
      const shot = sheet ? await sheet.screenshot({ type: "png" }) : await page.screenshot({ type: "png", fullPage: true });
      return new Response(Buffer.from(shot), {
        headers: {
          "content-type": "image/png",
          "content-disposition": `attachment; filename="${title}.png"`,
          "cache-control": "private, no-store",
        },
      });
    }
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    const name = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim()}.pdf`;
    return new Response(Buffer.from(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `${fixedName ? "attachment" : "inline"}; filename="${fixedName ?? "document"}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[api/pdf]", msg);
    return new Response(msg.slice(0, 300), { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } });
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
