/**
 * Step 46b/c: makes the PDFs attached to the daily email with the same headless Chrome as /api/pdf.
 * A job is either an HTML document (images must be public URLs) or a page URL (A4 landscape report).
 * All jobs share one browser and run side by side. A job that fails returns null (the email still goes).
 */
export type PdfJob = { html: string } | { url: string; viewport?: { width: number; height: number } };

export async function renderPdfs(jobs: PdfJob[], timeoutMs = 30_000): Promise<(Buffer | null)[]> {
  if (!jobs.length) return [];
  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([import("@sparticuz/chromium"), import("puppeteer-core")]);
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    browser = await puppeteer.launch({
      args: chromium.args,
      executablePath: process.env.CHROME_PATH || (await chromium.executablePath()),
      headless: true,
      defaultViewport: { width: 794, height: 1123 },
    });
    const b = browser;
    return await Promise.all(
      jobs.map(async (job) => {
        const page = await b.newPage();
        try {
          if ("url" in job) {
            if (job.viewport) await page.setViewport(job.viewport);
            await page.goto(job.url, { waitUntil: "networkidle0", timeout: timeoutMs });
            if (new URL(page.url()).pathname.startsWith("/login")) throw new Error("report link was not accepted (login page)");
          } else {
            await page.setContent(job.html, { waitUntil: "load", timeout: timeoutMs });
            await page.waitForNetworkIdle({ idleTime: 500, timeout: 15_000 }).catch(() => undefined);
          }
          await page.evaluate(async () => {
            await document.fonts.ready;
            await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => (img.onload = img.onerror = r)))));
          });
          await page.emulateMediaType("print");
          return Buffer.from(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
        } catch (e) {
          console.error("[html-pdf]", e instanceof Error ? e.message : e);
          return null;
        } finally {
          await page.close().catch(() => undefined);
        }
      }),
    );
  } catch (e) {
    console.error("[html-pdf] launch", e instanceof Error ? e.message : e);
    return jobs.map(() => null);
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
