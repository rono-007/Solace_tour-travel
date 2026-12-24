import { NextResponse } from "next/server";
import { backendFetch } from "../../../../lib/api.server";

const ALLOWED_ADMIN_ROUTES = [
  { methods: ["POST"], pattern: /^login$/ },
  { methods: ["POST"], pattern: /^logout$/ },
  { methods: ["GET"], pattern: /^me$/ },
  { methods: ["POST"], pattern: /^change-password$/ },

  // Tour packages & revisions
  { methods: ["GET", "POST"], pattern: /^tours$/ },
  { methods: ["GET", "PATCH", "DELETE"], pattern: /^tours\/[0-9a-f-]{36}$/i },
  { methods: ["DELETE"], pattern: /^tours\/[0-9a-f-]{36}\/permanent$/i },
  {
    methods: ["GET", "POST"],
    pattern: /^tours\/[0-9a-f-]{36}\/(publish|archive|restore|preview|revisions|revisions\/restore)$/i,
  },

  // Destinations & categories
  { methods: ["GET", "POST"], pattern: /^destinations$/ },
  { methods: ["GET", "POST"], pattern: /^destinations\/categories$/ },
  { methods: ["PATCH"], pattern: /^destinations\/categories\/[0-9a-f-]{36}$/i },
  { methods: ["PATCH", "DELETE"], pattern: /^destinations\/[0-9a-f-]{36}$/i },
  { methods: ["DELETE"], pattern: /^destinations\/[0-9a-f-]{36}\/permanent$/i },
  { methods: ["POST"], pattern: /^destinations\/[0-9a-f-]{36}\/restore$/i },

  // Media library
  { methods: ["GET", "POST"], pattern: /^media$/ },
  { methods: ["GET", "PUT", "DELETE"], pattern: /^media\/[0-9a-f-]{36}$/i },
  { methods: ["GET"], pattern: /^media\/[0-9a-f-]{36}\/(references|raw)$/i },

  // CMS documents, revisions, & redirects
  { methods: ["GET"], pattern: /^cms\/documents$/ },
  { methods: ["GET"], pattern: /^cms\/reserved-slugs$/ },
  { methods: ["POST"], pattern: /^cms\/pages$/ },
  { methods: ["GET", "PUT"], pattern: /^cms\/documents\/[0-9a-f-]{36}$/i },
  {
    methods: ["GET", "POST"],
    pattern: /^cms\/documents\/[0-9a-f-]{36}\/(preview|publish|archive|revisions|restore)$/i,
  },
  { methods: ["GET", "POST"], pattern: /^cms\/redirects$/ },
  { methods: ["DELETE"], pattern: /^cms\/redirects\/[0-9a-f-]{36}$/i },

  // Enquiries & email outbox
  { methods: ["GET"], pattern: /^enquiries$/ },
  { methods: ["GET"], pattern: /^enquiries\/(overview|export)$/ },
  { methods: ["GET"], pattern: /^enquiries\/outbox\/failed$/ },
  { methods: ["GET", "PATCH"], pattern: /^enquiries\/[0-9a-f-]{36}$/i },
  { methods: ["GET"], pattern: /^enquiries\/[0-9a-f-]{36}\/outbox-events$/i },
  { methods: ["POST"], pattern: /^enquiries\/[0-9a-f-]{36}\/notes$/i },
  { methods: ["POST"], pattern: /^enquiries\/outbox\/[0-9a-f-]{36}\/retry$/i },

  // Promotions
  { methods: ["GET", "POST"], pattern: /^promotions$/ },
  { methods: ["PATCH", "DELETE"], pattern: /^promotions\/[0-9a-f-]{36}$/i },
  { methods: ["POST"], pattern: /^promotions\/[0-9a-f-]{36}\/restore$/i },

  // Staff users
  { methods: ["GET", "POST"], pattern: /^users$/ },
  { methods: ["PATCH", "DELETE"], pattern: /^users\/[0-9a-f-]{36}$/i },
  { methods: ["POST"], pattern: /^users\/[0-9a-f-]{36}\/revoke-sessions$/i },

  // Audit logs, analytics summary & allowlisted settings
  { methods: ["GET"], pattern: /^audit-logs$/ },
  { methods: ["GET"], pattern: /^analytics\/(dashboard|summary)$/ },
  { methods: ["GET"], pattern: /^settings$/ },
  { methods: ["PUT"], pattern: /^settings\/[a-z0-9_.-]{1,64}$/i },
];

function isRouteAllowed(method, subPath) {
  return ALLOWED_ADMIN_ROUTES.some(
    (rule) => rule.methods.includes(method) && rule.pattern.test(subPath),
  );
}

function getEffectiveHost(request) {
  const forwarded = request.headers.get("x-forwarded-host");
  return (forwarded || request.headers.get("host") || "").split(",")[0].trim().toLowerCase();
}

function verifySameOriginCsrf(request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return true;

  const host = getEffectiveHost(request);
  if (!host) return false;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      return parsedOrigin.host.toLowerCase() === host;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const parsedRef = new URL(referer);
      return parsedRef.host.toLowerCase() === host;
    } catch {
      return false;
    }
  }

  return false;
}

function sanitizeSetCookieForHostOnly(cookieHeader) {
  // Strip any Domain=... attribute so cookies remain host-only on whichever domain serves the admin UI
  return cookieHeader
    .split(";")
    .filter((part) => !part.trim().toLowerCase().startsWith("domain="))
    .join(";");
}

async function handleProxy(request, context) {
  const { path } = await context.params;
  const subPath = Array.isArray(path) ? path.join("/") : "";
  const method = request.method.toUpperCase();

  if (!subPath || !isRouteAllowed(method, subPath)) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Admin API endpoint is not allowlisted." } },
      { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
    );
  }

  if (!verifySameOriginCsrf(request)) {
    return NextResponse.json(
      { error: { code: "CSRF_FORBIDDEN", message: "Cross-origin state mutation blocked." } },
      { status: 403, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
    );
  }

  const url = new URL(request.url);
  const queryString = url.search || "";
  const targetBackendPath = `/admin/${subPath}${queryString}`;

  const forwardHeaders = new Headers();
  const cookie = request.headers.get("cookie");
  if (cookie) forwardHeaders.set("cookie", cookie);

  const contentType = request.headers.get("content-type");
  if (contentType) forwardHeaders.set("content-type", contentType);

  const host = getEffectiveHost(request);
  if (host) {
    forwardHeaders.set("x-forwarded-host", host);
    const proto = request.headers.get("x-forwarded-proto") || (url.protocol.replace(":", "") || "https");
    forwardHeaders.set("origin", `${proto}://${host}`);
  }

  const init = {
    method,
    cache: "no-store",
    headers: forwardHeaders,
  };

  if (method !== "GET" && method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  let upstream;
  try {
    upstream = await backendFetch(targetBackendPath, init);
  } catch {
    return NextResponse.json(
      { error: { code: "UPSTREAM_UNAVAILABLE", message: "Backend API service is unavailable." } },
      { status: 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
    );
  }

  const resHeaders = new Headers();
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) resHeaders.set("Content-Type", upstreamType);
  const disposition = upstream.headers.get("content-disposition");
  if (disposition) resHeaders.set("Content-Disposition", disposition);
  resHeaders.set("Cache-Control", "private, no-store");
  resHeaders.set("X-Robots-Tag", "noindex, nofollow, noarchive");

  const setCookies =
    typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : upstream.headers.get("set-cookie")
        ? [upstream.headers.get("set-cookie")]
        : [];

  for (const sc of setCookies) {
    if (sc) {
      resHeaders.append("Set-Cookie", sanitizeSetCookieForHostOnly(sc));
    }
  }

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}

export async function GET(request, context) {
  return handleProxy(request, context);
}

export async function POST(request, context) {
  return handleProxy(request, context);
}

export async function PUT(request, context) {
  return handleProxy(request, context);
}

export async function PATCH(request, context) {
  return handleProxy(request, context);
}

export async function DELETE(request, context) {
  return handleProxy(request, context);
}
