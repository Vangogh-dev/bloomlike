import { NextResponse, type NextRequest } from "next/server";

/**
 * A quick look at the cookie so visitors go straight to the right page. It proves
 * nothing: every page and API route checks the session itself.
 */
export function proxy(req: NextRequest) {
  const signedIn = req.cookies.getAll().some((c) => c.name.startsWith("authjs.session-token") || c.name.startsWith("__Secure-authjs.session-token"));
  const { pathname } = req.nextUrl;
  if (pathname === "/") return NextResponse.redirect(new URL(signedIn ? "/market" : "/signin", req.url));
  if (!signedIn) return NextResponse.redirect(new URL("/signin", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/market", "/i/:path*", "/news", "/screen", "/watch/:path*", "/usage", "/help", "/settings"],
};
