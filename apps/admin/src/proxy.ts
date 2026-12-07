import { type NextRequest, NextResponse } from "next/server";
import { accessCheckRequired, verifyAccessJwt } from "@/lib/cf-access";

export async function proxy(request: NextRequest) {
  // In production, only requests carrying a genuine Cloudflare Access pass for admin.bbhub.app
  // get through. This is the outer lock; the API still checks the admin role on every request.
  if (accessCheckRequired()) {
    const verdict = await verifyAccessJwt(request.headers.get("cf-access-jwt-assertion"));
    if (!verdict.ok) {
      return new NextResponse("Sign in through admin.bbhub.app (Cloudflare Access).", {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      });
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' http://localhost:4000 https:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  // Next.js reads the nonce from the request's CSP header and stamps it on its own scripts;
  // with 'strict-dynamic', any script without it is blocked and the dashboard never loads.
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
