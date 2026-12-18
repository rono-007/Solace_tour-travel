import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/env";
import { hashClientIp } from "../utils/crypto";
import { fail } from "../utils/response";

interface BucketState {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, BucketState>();

export function clearRateLimitBucketsForTests() {
  memoryBuckets.clear();
}

export function rateLimitMiddleware(options: {
  bucket: string;
  maxRequests: number;
  windowSeconds: number;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const rawIp =
      c.req.header("CF-Connecting-IP") ||
      c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ||
      "127.0.0.1";
    const ipHash = await hashClientIp(rawIp);
    const key = `${options.bucket}:${ipHash}`;
    const now = Math.floor(Date.now() / 1000);

    // Prune expired buckets opportunistically to keep memory bounded
    if (memoryBuckets.size > 2000) {
      for (const [k, state] of memoryBuckets.entries()) {
        if (state.resetAt <= now) memoryBuckets.delete(k);
      }
    }

    const existing = memoryBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      memoryBuckets.set(key, {
        count: 1,
        resetAt: now + options.windowSeconds,
      });
      await next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfter = Math.max(1, existing.resetAt - now);
      c.header("Retry-After", String(retryAfter));
      return fail(
        c,
        429,
        "RATE_LIMITED",
        "Too many requests. Please try again later.",
      );
    }

    existing.count += 1;
    await next();
  };
}
