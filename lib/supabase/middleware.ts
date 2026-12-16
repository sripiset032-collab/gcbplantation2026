import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/env";
import { USER_EMAIL_HEADER, USER_ID_HEADER } from "@/lib/supabase/session-headers";
import { verifyReportToken } from "@/lib/report-token";

const PUBLIC_PATHS = ["/login", "/forgot-password", "/auth", "/manifest.webmanifest", "/api/line/webhook", "/api/cron"];

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

/**
 * Refreshes the Supabase session cookie, guards private routes, and passes the
 * verified user id on to the page (one auth check per request instead of two).
 */
export async function updateSession(request: NextRequest) {
  const { url, anonKey } = supabaseEnv();
  const cookiesToApply: CookieToSet[] = [];
  const headersToApply: Record<string, string> = {};

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        cookiesToApply.push(...cookiesToSet);
        Object.assign(headersToApply, headers ?? {});
      },
    },
  });

  // getClaims() verifies the JWT locally when the project uses JWT signing keys,
  // and falls back to a getUser() round trip otherwise. It also refreshes an expired session.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  const email = typeof claims?.email === "string" ? claims.email : "";

  // Forward the request (with any refreshed cookie) plus the verified user, never a client-sent copy.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(USER_ID_HEADER);
  requestHeaders.delete(USER_EMAIL_HEADER);
  if (userId) {
    requestHeaders.set(USER_ID_HEADER, userId);
    requestHeaders.set(USER_EMAIL_HEADER, encodeURIComponent(email));
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  cookiesToApply.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
  Object.entries(headersToApply).forEach(([key, value]) => response.headers.set(key, value));

  const { pathname } = request.nextUrl;
  const isPublic =
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
    // step 46c: the daily email cron opens the executive report with a short-lived signed token
    (pathname === "/reports/daily-executive" && !!(await verifyReportToken(request.nextUrl.searchParams.get("rt"))));

  if (!userId && !isPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    if (pathname !== "/") loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return redirectWithCookies(loginUrl, response);
  }

  if (userId && pathname === "/login") {
    const home = request.nextUrl.clone();
    home.pathname = "/dashboard";
    home.search = "";
    return redirectWithCookies(home, response);
  }

  return response;
}

function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
