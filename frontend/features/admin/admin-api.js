"use client";

export class AdminApiError extends Error {
  constructor(message, status, code, fields) {
    super(message);
    this.status = status;
    this.code = code || "API_ERROR";
    this.fields = fields || null;
  }
}

export async function adminApiWithMeta(path, options = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers = new Headers(options.headers || {});
  if (!isFormData && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`/api/admin${cleanPath}`, {
    ...options,
    credentials: "include",
    headers,
    body:
      !isFormData && options.body && typeof options.body !== "string"
        ? JSON.stringify(options.body)
        : options.body,
  });

  let json = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    json = await res.json().catch(() => null);
  }

  if (!res.ok) {
    const err = json?.error;
    const fieldMsg = err?.fields
      ? Object.entries(err.fields)
          .map(([k, msgs]) => `${k}: ${(msgs || []).join(", ")}`)
          .join("; ")
      : "";
    throw new AdminApiError(
      fieldMsg ? `${err?.message || "Validation failed"} (${fieldMsg})` : err?.message || `Request failed (${res.status})`,
      res.status,
      err?.code,
      err?.fields,
    );
  }

  return {
    data: json?.data ?? json,
    meta: json?.meta ?? null,
  };
}

export async function adminApi(path, options = {}) {
  const { data } = await adminApiWithMeta(path, options);
  return data;
}

export async function triggerFrontendRevalidate(options = {}) {
  const payload =
    typeof options === "string"
      ? { scope: "cms_page", path: options || "/" }
      : {
          scope: options?.scope,
          path: options?.path || undefined,
          slug: options?.slug || undefined,
          previousSlug: options?.previousSlug || undefined,
        };

  try {
    const res = await fetch("/api/admin/revalidate", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          json?.error?.message || `Cache refresh failed (${res.status}).`,
      };
    }
    return { ok: true, data: json?.data ?? json };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      error: e?.message || "Cache refresh request failed.",
    };
  }
}
