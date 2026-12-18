import { NextResponse } from "next/server";
import { backendFetch, hasBackendConnection } from "../../../../../lib/api.server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION_REGEX = /^[1-9]\d{0,9}$/;

export async function GET(request, { params }) {
  const { id } = await params;
  if (!id || !UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Media asset not found." } },
      { status: 404 },
    );
  }

  if (!(await hasBackendConnection())) {
    return NextResponse.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: "Media backend is unavailable." } },
      { status: 503 },
    );
  }

  const version = request.nextUrl?.searchParams?.get("v") || "";
  const validVersion = VERSION_REGEX.test(version) ? version : "";
  const backendPath = validVersion ? `/media/${id}?v=${validVersion}` : `/media/${id}`;

  try {
    const upstream = await backendFetch(backendPath, {
      method: "GET",
      headers: { Accept: "image/*" },
      cache: validVersion ? "force-cache" : "no-store",
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Media asset not found." } },
        { status: upstream.status === 404 ? 404 : 502 },
      );
    }

    const headers = new Headers();
    headers.set(
      "Content-Type",
      upstream.headers.get("Content-Type") || "application/octet-stream",
    );
    headers.set(
      "Cache-Control",
      upstream.headers.get("Cache-Control") ||
        (validVersion
          ? "public, max-age=31536000, immutable"
          : "public, max-age=300"),
    );
    headers.set("X-Content-Type-Options", "nosniff");
    const etag = upstream.headers.get("ETag");
    if (etag) headers.set("ETag", etag);
    const length = upstream.headers.get("Content-Length");
    if (length) headers.set("Content-Length", length);

    return new Response(upstream.body, {
      status: 200,
      headers,
    });
  } catch {
    return NextResponse.json(
      { error: { code: "MEDIA_FETCH_ERROR", message: "Unable to load media asset." } },
      { status: 502 },
    );
  }
}
