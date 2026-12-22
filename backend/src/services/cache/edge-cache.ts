import type { Context } from "hono";
import { createDb } from "../../database/client";
import type { AppEnv } from "../../types/env";
import { readScopeVersion, type SyncScope } from "./sync-state";

const CORE_PURGE_PATHS = [
  "/api/v1/catalogue/bootstrap",
  "/api/v1/catalogue/manifest",
  "/api/v1/special-packages?placement=homepage",
  "/api/v1/tour-types",
  "/api/v1/packages",
  "/api/v1/cms/site",
];

function getDefaultCache(): Cache | null {
  try {
    const store = (globalThis as { caches?: { default?: Cache } }).caches;
    return store?.default ?? null;
  } catch {
    return null;
  }
}

function runInBackground(c: Context<AppEnv>, promise: Promise<unknown>) {
  try {
    if (c.executionCtx && typeof c.executionCtx.waitUntil === "function") {
      c.executionCtx.waitUntil(promise);
      return;
    }
  } catch {
    // Hono throws when ExecutionContext is absent (e.g. Vitest unit/integration tests)
  }
  void promise.catch(() => {});
}

function buildCacheKeyRequest(url: URL): Request {
  return new Request(url.toString(), { method: "GET" });
}

export async function withEdgeCache(
  c: Context<AppEnv>,
  options: {
    etag?: string;
    cacheControl?: string;
    skipEdgeLookup?: boolean;
    syncScope?: SyncScope;
  },
  compute: () => Promise<Response>,
): Promise<Response> {
  const ifNoneMatch = c.req.header("If-None-Match")?.trim();
  const cache = !options.skipEdgeLookup ? getDefaultCache() : null;
  const keyUrl = new URL(c.req.url);

  if (cache && options.syncScope && c.env?.DB) {
    const db = createDb(c.env.DB);
    const scopeVersion = await readScopeVersion(db, options.syncScope);
    keyUrl.searchParams.set("_cv", String(scopeVersion));
  }

  const cacheKey = buildCacheKeyRequest(keyUrl);

  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const cachedEtag = cached.headers.get("ETag");
        if (ifNoneMatch && cachedEtag && ifNoneMatch === cachedEtag) {
          return new Response(null, {
            status: 304,
            headers: {
              ETag: cachedEtag,
              "Cache-Control":
                cached.headers.get("Cache-Control") || "public, max-age=60",
              "X-Solace-Cache": "HIT-304",
            },
          });
        }
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set("X-Solace-Cache", "HIT");
        return new Response(cached.body, {
          status: cached.status,
          headers: hitHeaders,
        });
      }
    } catch {
      // Fall back cleanly to D1 computation
    }
  }

  const fresh = await compute();
  if (fresh.status !== 200) return fresh;

  const freshEtag = fresh.headers.get("ETag") || options.etag;
  const outHeaders = new Headers(fresh.headers);
  if (options.cacheControl && !outHeaders.has("Cache-Control")) {
    outHeaders.set("Cache-Control", options.cacheControl);
  }
  if (freshEtag) {
    outHeaders.set("ETag", freshEtag);
  }
  outHeaders.set("X-Solace-Cache", "MISS");

  const finalRes = new Response(fresh.body, {
    status: 200,
    headers: outHeaders,
  });

  if (cache) {
    const forCache = finalRes.clone();
    runInBackground(
      c,
      cache.put(cacheKey, forCache).catch(() => {}),
    );
  }

  if (ifNoneMatch && freshEtag && ifNoneMatch === freshEtag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: freshEtag,
        "Cache-Control":
          outHeaders.get("Cache-Control") || "public, max-age=60",
        "X-Solace-Cache": "REVALIDATED-304",
      },
    });
  }

  return finalRes;
}

export async function purgePublicEdgeCaches(
  c: Context<AppEnv>,
  extraPaths: string[] = [],
): Promise<void> {
  const cache = getDefaultCache();
  if (!cache) return;

  const reqOrigin = new URL(c.req.url).origin;
  const origins = [...new Set([reqOrigin, "https://solace-api.internal"])];
  const allPaths = [...new Set([...CORE_PURGE_PATHS, ...extraPaths])];

  const deletions: Promise<boolean>[] = [];
  for (const origin of origins) {
    for (const path of allPaths) {
      const key = buildCacheKeyRequest(new URL(path, origin));
      deletions.push(cache.delete(key).catch(() => false));
    }
  }

  runInBackground(c, Promise.all(deletions));
}
