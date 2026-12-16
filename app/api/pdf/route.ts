import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { EXEC_REPORT_RE, renderPage } from "@/lib/report-render";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Only these pages can be turned into a PDF. */
const ALLOWED = [
  /^\/dn\/[0-9a-f-]{36}$/i,
  /^\/report\/tasks(\?date=\d{4}-\d{2}-\d{2})?$/,
  // step 47: Daily Executive Report (A4 landscape), filters only
  EXEC_REPORT_RE,
];

/**
 * GET /api/pdf?path=/dn/<id>
 * Opens the page in a headless Chrome on the server (signed in as the same user,
 * by passing on their cookies) and returns Chrome's "Save as PDF" of it.
 * Step 47: &format=png (executive report only) and &name=<ascii file name>.
 */
export async function GET(request: NextRequest) {
  await requireSession();
  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!ALLOWED.some((re) => re.test(path))) return new Response("bad path", { status: 400 });
  const png = EXEC_REPORT_RE.test(path) && request.nextUrl.searchParams.get("format") === "png";
  const rawName = request.nextUrl.searchParams.get("name") ?? "";
  const fixedName = /^[A-Za-z0-9_-]{1,80}$/.test(rawName) ? rawName : null;

  try {
    const r = await renderPage(request, path, png ? { png: true } : { pdf: true });
    const title = fixedName ?? r.title;
    if (png) {
      return new Response(new Uint8Array(r.png!), {
        headers: { "content-type": "image/png", "content-disposition": `attachment; filename="${fixedName ?? "report"}.png"`, "cache-control": "private, no-store" },
      });
    }
    const name = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim()}.pdf`;
    return new Response(new Uint8Array(r.pdf!), {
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
  }
}
