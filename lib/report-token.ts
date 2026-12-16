/**
 * Step 46c: short-lived signed link so the 07:00 cron (no signed-in user) can open
 * /reports/daily-executive in headless Chrome and attach it to the daily email.
 * Token = "<expires ms>.<p|n>.<hex HMAC-SHA256 with CRON_SECRET>" (p = show profit).
 * Uses Web Crypto, so it works in the middleware and in Node.
 */
const enc = new TextEncoder();

async function sign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`gcb-exec-report|${payload}`)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function makeReportToken(showProfit: boolean, ttlMs = 10 * 60_000): Promise<string | null> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return null;
  const payload = `${Date.now() + ttlMs}.${showProfit ? "p" : "n"}`;
  return `${payload}.${await sign(payload, secret)}`;
}

/** null = not valid; otherwise whether the report may show profit. */
export async function verifyReportToken(token: string | null | undefined): Promise<{ showProfit: boolean } | null> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !token) return null;
  const m = /^(\d{10,16})\.([pn])\.([0-9a-f]{64})$/.exec(token);
  if (!m || Number(m[1]) < Date.now()) return null;
  const want = await sign(`${m[1]}.${m[2]}`, secret);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ m[3].charCodeAt(i);
  return diff === 0 ? { showProfit: m[2] === "p" } : null;
}
