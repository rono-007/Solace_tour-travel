import "server-only";
import { cache } from "react";

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");
const LOCAL_DEV_API_BASE = "http://127.0.0.1:8787";

function readCloudflareEnv() {
  // OpenNext Workers and `initOpenNextCloudflareForDev()` populate this symbol synchronously.
  // Never spawn `getCloudflareContext({ async: true })` / Wrangler Miniflare on demand inside `next dev`,
  // which stalls cold requests (~3-30s) and triggers legacy transitive Wrangler warnings.
  return globalThis[CLOUDFLARE_CONTEXT_SYMBOL]?.env || {};
}

export const getBackendTransport = cache(async () => {
  const cfEnv = readCloudflareEnv();

  if (cfEnv?.SOLACE_API && typeof cfEnv.SOLACE_API.fetch === "function") {
    return {
      mode: "service-binding",
      serviceBinding: cfEnv.SOLACE_API,
      baseUrl: "https://solace-api.internal",
      catalogueSource: cfEnv.CATALOGUE_SOURCE || process.env.CATALOGUE_SOURCE,
    };
  }

  const configuredUrl =
    process.env.API_BASE_URL ||
    (typeof cfEnv?.API_BASE_URL === "string" ? cfEnv.API_BASE_URL : "") ||
    (process.env.NODE_ENV === "development" ? LOCAL_DEV_API_BASE : "");

  if (configuredUrl) {
    return {
      mode: "http",
      serviceBinding: null,
      baseUrl: configuredUrl,
      catalogueSource: cfEnv?.CATALOGUE_SOURCE || process.env.CATALOGUE_SOURCE,
    };
  }

  return {
    mode: "none",
    serviceBinding: null,
    baseUrl: "",
    catalogueSource: cfEnv?.CATALOGUE_SOURCE || process.env.CATALOGUE_SOURCE,
  };
});

export async function hasBackendConnection() {
  const transport = await getBackendTransport();
  return transport.mode !== "none";
}

export async function backendFetch(path, options = {}) {
  const transport = await getBackendTransport();
  if (transport.mode === "none") {
    throw new Error("The enquiry service is not connected yet.");
  }

  const targetUrl = new URL("/api/v1" + path, transport.baseUrl);
  if (transport.mode === "service-binding" && transport.serviceBinding) {
    const { next: _next, ...init } = options;
    const req = new Request(targetUrl.toString(), {
      ...init,
      signal: init.signal || AbortSignal.timeout(8000),
    });
    return transport.serviceBinding.fetch(req);
  }

  return fetch(targetUrl, {
    ...options,
    signal: options.signal || AbortSignal.timeout(8000),
  });
}

export async function apiRequest(path, options = {}) {
  const response = await backendFetch(path, options);
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error = new Error(
      body?.error?.message || "The service is temporarily unavailable.",
    );
    error.status = response.status;
    error.fields = body?.error?.fields;
    throw error;
  }
  return body?.data;
}
