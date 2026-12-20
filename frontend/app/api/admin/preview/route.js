import { draftMode } from "next/headers";
import { NextResponse } from "next/server";
import { backendFetch } from "../../../../lib/api.server";

function sanitizePreviewRedirect(rawTarget) {
  if (!rawTarget || typeof rawTarget !== "string") return "/";
  const trimmed = rawTarget.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  if (trimmed.startsWith("/admin") || trimmed.startsWith("/api")) return "/";
  return trimmed;
}

async function verifyAdminSession(request) {
  const cookie = request.headers.get("cookie") || "";
  try {
    const res = await backendFetch("/admin/me", {
      method: "GET",
      cache: "no-store",
      headers: cookie ? { cookie } : {},
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  if (url.searchParams.get("exit") === "1") {
    const draft = await draftMode();
    draft.disable();
    const target = sanitizePreviewRedirect(url.searchParams.get("returnTo") || "/");
    return NextResponse.redirect(new URL(target, request.url), {
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const authorized = await verifyAdminSession(request);
  if (!authorized) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Staff authentication required for draft preview." } },
      { status: 401, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
    );
  }

  const draft = await draftMode();
  draft.enable();

  const targetPath = sanitizePreviewRedirect(url.searchParams.get("path") || "/");
  const destUrl = new URL(targetPath, request.url);
  destUrl.searchParams.set("preview", "1");

  return NextResponse.redirect(destUrl, {
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

export async function DELETE(request) {
  const draft = await draftMode();
  draft.disable();
  return NextResponse.json(
    { data: { preview: false } },
    { status: 200, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
  );
}
