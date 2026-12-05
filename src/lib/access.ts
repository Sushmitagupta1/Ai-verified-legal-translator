/**
 * Optional password gate for exposing Nyayadoot outside the local machine.
 *
 * The app has no user accounts: it was built to run on the operator's own
 * machine. A public URL must not serve case documents to whoever finds it, so
 * when `NYD_ACCESS_PASSWORD` is set every page and API route except the login
 * form and the health probe requires the matching cookie.
 *
 * This file must stay free of Node-only imports: it is used from middleware.
 */

export const ACCESS_COOKIE = "nyd_access";

export function accessPassword(): string {
  return (process.env.NYD_ACCESS_PASSWORD ?? "").trim();
}

export function accessEnabled(): boolean {
  return accessPassword().length > 0;
}

/** Deterministic cookie value so the middleware never stores the password itself. */
export async function accessToken(password = accessPassword()): Promise<string> {
  const bytes = new TextEncoder().encode(`nyayadoot-access:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Only same-origin relative paths; never an open redirect. */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}
