import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { backendFetch } from "../../../../lib/api.server";
import {
  hasRevalidatePermission,
  isSafeRelativePath,
  isValidSlugSegment,
  REVALIDATE_SCOPES,
} from "../../../../lib/revalidate-policy";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function POST(request) {
  const origin = request.headers.get("origin");
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (origin && host) {
    try {
      if (new URL(origin).host.toLowerCase() !== host) {
        return NextResponse.json(
          { error: { code: "CSRF_FORBIDDEN", message: "Invalid origin." } },
          { status: 403, headers: NO_STORE_HEADERS },
        );
      }
    } catch {
      return NextResponse.json(
        { error: { code: "CSRF_FORBIDDEN", message: "Invalid origin." } },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
  }

  let permissions = [];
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
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }
    const meJson = await res.json().catch(() => null);
    permissions = Array.isArray(meJson?.data?.permissions)
      ? meJson.data.permissions
      : [];
  } catch {
    return NextResponse.json(
      { error: { code: "UPSTREAM_UNAVAILABLE", message: "Auth check failed." } },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const scope = typeof body?.scope === "string" ? body.scope.trim() : "";
  if (!scope || !REVALIDATE_SCOPES[scope]) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_SCOPE",
          message: "A valid mutation revalidation scope is required.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (!hasRevalidatePermission(permissions, scope)) {
    return NextResponse.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "You do not have permission to refresh this cache scope.",
        },
      },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const refreshedTags = [];
  const refreshedPaths = [];

  const markTag = (tag) => {
    revalidateTag(tag, "max");
    refreshedTags.push(tag);
  };
  const markPath = (targetPath, type) => {
    if (type) {
      revalidatePath(targetPath, type);
    } else {
      revalidatePath(targetPath);
    }
    refreshedPaths.push(type ? `${targetPath} (${type})` : targetPath);
  };

  if (scope === "cms_page") {
    markTag("cms");
    const slug = isValidSlugSegment(body.slug) ? body.slug : null;
    const prevSlug = isValidSlugSegment(body.previousSlug) ? body.previousSlug : null;
    if (slug) {
      markTag(`cms-page:${slug}`);
      markPath(slug === "home" ? "/" : `/${slug}`);
    }
    if (prevSlug && prevSlug !== slug) {
      markTag(`cms-page:${prevSlug}`);
      markPath(prevSlug === "home" ? "/" : `/${prevSlug}`);
    }
    if (isSafeRelativePath(body.path) && !refreshedPaths.includes(body.path)) {
      markPath(body.path);
    }
    markPath("/sitemap.xml");
  } else if (scope === "cms_template") {
    markTag("cms");
    markPath("/tours", "layout");
    if (isSafeRelativePath(body.path)) {
      markPath(body.path);
    }
  } else if (scope === "cms_appearance") {
    markTag("cms");
    markTag("site-config");
    markPath("/", "layout");
  } else if (scope === "catalogue") {
    markTag("catalogue");
    markPath("/");
    markPath("/tours", "layout");
    markPath("/sitemap.xml");
    if (isSafeRelativePath(body.path) && body.path !== "/") {
      markPath(body.path);
    }
  } else if (scope === "promotions") {
    markTag("catalogue");
    markPath("/");
  } else if (scope === "settings") {
    markTag("site-config");
    markPath("/", "layout");
  } else if (scope === "media") {
    markTag("cms");
    markTag("catalogue");
    if (isSafeRelativePath(body.path)) {
      markPath(body.path);
    }
  }

  return NextResponse.json(
    {
      data: {
        revalidated: true,
        scope,
        tags: refreshedTags,
        paths: refreshedPaths,
        at: Date.now(),
      },
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
