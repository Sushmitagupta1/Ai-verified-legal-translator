import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  accessEnabled,
  accessPassword,
  accessToken,
  safeNextPath,
} from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Behind a tunnel or reverse proxy, `req.url` carries the internal address
 * (localhost:3100), not the public one. Redirecting there would send the
 * browser to a host it cannot reach, so rebuild the origin from the forwarded
 * headers the proxy sets.
 */
function publicOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const password = String(form.get("password") ?? "");
  const next = safeNextPath(String(form.get("next") ?? "/"));
  const origin = publicOrigin(req);

  if (!accessEnabled()) {
    return NextResponse.redirect(new URL(next, origin), 303);
  }

  if (password !== accessPassword()) {
    const failed = new URL("/login", origin);
    failed.searchParams.set("error", "1");
    if (next !== "/") failed.searchParams.set("next", next);
    return NextResponse.redirect(failed, 303);
  }

  const res = NextResponse.redirect(new URL(next, origin), 303);
  const secure =
    req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
  res.cookies.set({
    name: ACCESS_COOKIE,
    value: await accessToken(),
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return res;
}
