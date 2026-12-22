import { NextResponse } from "next/server";
import { backendFetch, hasBackendConnection } from "../../../../../lib/api.server";

const ALLOWED_ACTIONS = new Set(["bootstrap", "manifest"]);
const SYNC_PARAM_REGEX = /^[a-zA-Z0-9:_-]{1,100}$/;

export async function GET(request, { params }) {
  const { action } = await params;
  if (!action || !ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Endpoint not found." } },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!(await hasBackendConnection())) {
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Catalogue backend is unavailable.",
        },
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const sp = request.nextUrl?.searchParams;
  const forwardedParams = new URLSearchParams();
  if (action === "manifest" && sp) {
    for (const key of ["since", "toursSince", "destSince", "catsSince", "offerKey"]) {
      const val = sp.get(key);
      if (val && SYNC_PARAM_REGEX.test(val)) {
        forwardedParams.set(key, val);
      }
    }
  }

  const qs = forwardedParams.toString();
  const backendPath = qs ? `/catalogue/${action}?${qs}` : `/catalogue/${action}`;

  const forwardHeaders = { Accept: "application/json" };
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) {
    forwardHeaders["If-None-Match"] = ifNoneMatch;
  }

  try {
    const upstream = await backendFetch(backendPath, {
      method: "GET",
      headers: forwardHeaders,
      cache: "no-store",
    });

    const headers = new Headers();
    headers.set(
      "Cache-Control",
      upstream.headers.get("Cache-Control") || "public, max-age=30",
    );
    const etag = upstream.headers.get("ETag");
    if (etag) headers.set("ETag", etag);
    const cacheState = upstream.headers.get("X-Solace-Cache");
    if (cacheState) headers.set("X-Solace-Cache", cacheState);

    if (upstream.status === 304) {
      return new Response(null, { status: 304, headers });
    }

    const contentType = upstream.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "UPSTREAM_UNAVAILABLE",
          message: "Unable to reach catalogue service.",
        },
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
