/**
 * Step 47c — headless Chrome on the server (signed in with the caller's cookies)
 * turns an app page into PDF and/or PNG. Used by /api/pdf and /api/reports/email.
 */
import type { NextRequest } from "next/server";

export const EXEC_REPORT_RE = /^\/reports\/daily-executive(\?[A-Za-z0-9=&%._-]*)?$/;

export interface RenderResult {
  title: string;
  pdf?: Buffer;
  png?: Buffer;
}

export async function renderPage(request: NextRequest, path: string, want: { pdf?: boolean; png?: boolean }): Promise<RenderResult> {
  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([import("@sparticuz/chromium"), import("puppeteer-core")]);
  const origin = request.nextUrl.origin;
  const exec = path.startsWith("/reports/daily-executive");
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    browser = await puppeteer.launch({
      args: chromium.args,
      executablePath: process.env.CHROME_PATH || (await chromium.executablePath()),
      headless: true,
      // A4 portrait at 96 dpi; the executive report is A4 landscape (PNG at 2× for LINE / email)
      defaultViewport: exec ? { width: 1160, height: 820, deviceScaleFactor: want.png ? 2 : 1 } : { width: 794, height: 1123 },
    });
    await browser.setCookie(
      ...request.cookies.getAll().map((c) => ({ name: c.name, value: c.value, domain: request.nextUrl.hostname, path: "/", secure: origin.startsWith("https") })),
    );
    const page = await browser.newPage();
    if (want.pdf && !want.png) await page.emulateMediaType("print");
    const target = exec ? `${path}${path.includes("?") ? "&" : "?"}bare=1` : path;
    await page.goto(origin + target, { waitUntil: "networkidle0", timeout: 40_000 });
    if (new URL(page.url()).pathname.startsWith("/login")) throw new Error("server could not sign in as you (login page)");
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => (img.onload = img.onerror = r)))));
    });
    const out: RenderResult = { title: (await page.title()) || "document" };
    if (want.png) {
      const sheet = await page.$("#report-sheet");
      out.png = Buffer.from(sheet ? await sheet.screenshot({ type: "png" }) : await page.screenshot({ type: "png", fullPage: true }));
    }
    if (want.pdf) {
      await page.emulateMediaType("print");
      out.pdf = Buffer.from(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
    }
    return out;
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
