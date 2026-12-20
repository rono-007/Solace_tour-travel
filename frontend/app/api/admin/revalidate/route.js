import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { backendFetch } from "../../../../lib/api.server";

export async function POST(request) {
  const origin = request.headers.get("origin");
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim().toLowerCase();
  if (origin && host) {
    try {
      if (new URL(origin).host.toLowerCase() !== host) {
        return NextResponse.json(
          { error: { code: "CSRF_FORBIDDEN", message: "Invalid origin." } },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
    } catch {
      return NextResponse.json(
        { error: { code: "CSRF_FORBIDDEN", message: "Invalid origin." } },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const cookie = request.headers.get("cookie") || "";
  try {
    const res = await backendFetch("/admin/me", {
      method: "GET",
      cache: "no-store",
      headers: cookie ? { cookie } : {},
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
  } catch {
    return NextResponse.json(
      { error: { code: "UPSTREAM_UNAVAILABLE", message: "Auth check failed." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  // Next.js 16 requires the cacheLife profile second argument for revalidateTag
  revalidateTag("cms", "max");
  revalidateTag("catalogue", "max");
  revalidateTag("site-config", "max");
  revalidatePath("/", "layout");
  if (typeof body.path === "string" && body.path.startsWith("/") && !body.path.startsWith("//")) {
    revalidatePath(body.path);
  }

  return NextResponse.json(
    { data: { revalidated: true, at: Date.now() } },
    { status: 200, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
  );
}
