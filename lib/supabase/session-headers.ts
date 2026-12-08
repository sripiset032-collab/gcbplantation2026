/**
 * Request headers the middleware sets after it has verified the Supabase session,
 * so Server Components and Server Actions don't have to ask Supabase Auth again.
 * The middleware always deletes any incoming copy first, so a browser can't fake them.
 */
export const USER_ID_HEADER = "x-gcb-user-id";
export const USER_EMAIL_HEADER = "x-gcb-user-email";
