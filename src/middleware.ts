import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, accessEnabled, accessPassword, accessToken } from "@/lib/access";

/**
 * Everything is private by default once a password is configured. The health
 * probe stays open so an uptime monitor (or a tunnel) can see that the process
 * is alive; it returns model/queue metadata only, never case material.
 */
const PUBLIC_PATHS = new Set(["/login", "/api/auth/login", "/api/health"]);

export async function middleware(req: NextRequest) {
  if (!accessEnabled()) return NextResponse.next();

  const { pathname, search } = req.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const cookie = req.cookies.get(ACCESS_COOKIE)?.value;
  if (cookie && cookie === (await accessToken(accessPassword()))) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Access password required." }, { status: 401 });
  }

  const login = req.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  const next = `${pathname}${search}`;
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
