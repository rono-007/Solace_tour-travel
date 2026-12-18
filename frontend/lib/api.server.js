import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");
const LOCAL_DEV_API_BASE = "http://127.0.0.1:8787";

async function readCloudflareEnv() {
  const fromGlobal = globalThis[CLOUDFLARE_CONTEXT_SYMBOL];
  if (fromGlobal?.env) {
    return fromGlobal.env;
  }

  // Never spin up Wrangler/Miniflare proxies inside `next build` or Node `next start`;
  // OpenNext Workers populate `globalThis[CLOUDFLARE_CONTEXT_SYMBOL]` directly.
  if (
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.NODE_ENV === "production"
  ) {
    return {};
  }

  try {
    const ctx = await getCloudflareContext({ async: true });
    return ctx?.env || {};
  } catch {
    return {};
  }
}

export async function getBackendTransport() {
  const cfEnv = await readCloudflareEnv();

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
}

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
    const req = new Request(targetUrl.toString(), init);
    return transport.serviceBinding.fetch(req);
  }

  return fetch(targetUrl, {
    ...options,
    signal: AbortSignal.timeout(8000),
  });
}

export async function apiRequest(path, options = {}) {
  const response = await backendFetch(path, options);
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(
      body.error?.message || "The service is temporarily unavailable.",
    );
    error.status = response.status;
    error.fields = body.error?.fields;
    throw error;
  }
  return body.data;
}
