import { NextResponse } from "next/server";

const ADMIN_EXACT_HOST = "admin.solace.in";

function normalizeHost(rawHost) {
  return String(rawHost || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
}

function isAdminHostname(hostname) {
  return (
    hostname === ADMIN_EXACT_HOST ||
    hostname.startsWith("admin.") ||
    hostname === "admin.localhost"
  );
}

export function proxy(request) {
  const { nextUrl } = request;
  const pathname = nextUrl.pathname;

  // Allow static assets & Next internals unmodified
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/assets") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  // Strip untrusted spoofable identity headers coming from outside
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("cf-access-jwt-assertion");
  requestHeaders.delete("x-solace-verified-staff");

  const forwardedHost = request.headers.get("x-forwarded-host");
  const rawHost = forwardedHost || request.headers.get("host") || "";
  const hostname = normalizeHost(rawHost);

  if (isAdminHostname(hostname)) {
    // Allow same-origin API adapters and public media assets directly on admin host
    if (pathname.startsWith("/api/admin") || pathname.startsWith("/api/v1/media")) {
      const response = NextResponse.next({ request: { headers: requestHeaders } });
      response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      return response;
    }

    // Allow authenticated draft preview (?preview=1 with Next draftMode cookie)
    // to render the actual public site on the admin host without rewriting to /admin.
    if (
      nextUrl.searchParams.get("preview") === "1" &&
      request.cookies.has("__prerender_bypass")
    ) {
      const response = NextResponse.next({ request: { headers: requestHeaders } });
      response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      return response;
    }

    // Rewrite admin subdomain paths cleanly onto /admin/*
    const rewriteUrl = nextUrl.clone();
    if (pathname === "/") {
      rewriteUrl.pathname = "/admin";
    } else if (!pathname.startsWith("/admin")) {
      rewriteUrl.pathname = `/admin${pathname}`;
    }

    const response =
      rewriteUrl.pathname !== pathname
        ? NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } })
        : NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return response;
  }

  // Main host / workers.dev: mark workers.dev mirror, admin, preview, and admin APIs as strictly noindex
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (
    hostname.endsWith(".workers.dev") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/api/admin") ||
    nextUrl.searchParams.has("preview")
  ) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|assets/|favicon\\.ico).*)",
  ],
};
