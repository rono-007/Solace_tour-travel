import type { MiddlewareHandler } from "hono";
import { createDb } from "../database/client";
import { extractSafeClientIp, recordAuditSafe } from "../modules/audit/service";
import type { AppBindings, AppEnv } from "../types/env";
import { hashClientIp } from "../utils/crypto";
import { fail } from "../utils/response";

export type RateLimitBindingKey =
  | "RL_PUBLIC_ENQUIRY"
  | "RL_AUTH"
  | "RL_ANALYTICS"
  | "RL_ADMIN_WRITE"
  | "RL_MEDIA_UPLOAD";

interface BucketState {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, BucketState>();

export function clearRateLimitBucketsForTests() {
  memoryBuckets.clear();
}

async function checkD1RateLimit(
  d1: D1Database,
  key: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = Math.floor(Date.now() / 1000);
  const nextReset = now + windowSeconds;

  const row = await d1
    .prepare(
      `INSERT INTO rate_limit_buckets (bucket_key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET
         count = CASE
           WHEN rate_limit_buckets.reset_at <= ? THEN 1
           ELSE rate_limit_buckets.count + 1
         END,
         reset_at = CASE
           WHEN rate_limit_buckets.reset_at <= ? THEN ?
           ELSE rate_limit_buckets.reset_at
         END
       RETURNING count, reset_at`,
    )
    .bind(key, nextReset, now, now, nextReset)
    .first<{ count: number; reset_at: number }>();

  if (!row) {
    return { allowed: true, retryAfter: 0 };
  }
  if (row.count > maxRequests) {
    return {
      allowed: false,
      retryAfter: Math.max(1, row.reset_at - now),
    };
  }
  return { allowed: true, retryAfter: 0 };
}

function checkMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number,
): { allowed: boolean; retryAfter: number } {
  const now = Math.floor(Date.now() / 1000);
  if (memoryBuckets.size > 2000) {
    for (const [k, state] of memoryBuckets.entries()) {
      if (state.resetAt <= now) memoryBuckets.delete(k);
    }
  }

  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSeconds });
    return { allowed: true, retryAfter: 0 };
  }
  if (existing.count >= maxRequests) {
    return { allowed: false, retryAfter: Math.max(1, existing.resetAt - now) };
  }
  existing.count += 1;
  return { allowed: true, retryAfter: 0 };
}

async function checkCloudflareOrDistributedLimit(
  bindings: AppBindings,
  options: {
    bindingName?: RateLimitBindingKey;
    key: string;
    maxRequests: number;
    windowSeconds: number;
    distributed?: boolean;
  },
): Promise<{ allowed: boolean; retryAfter: number }> {
  // 1. Cloudflare native edge RateLimit binding
  if (options.bindingName) {
    const binding = bindings[options.bindingName];
    if (binding && typeof binding.limit === "function") {
      const outcome = await binding.limit({ key: options.key });
      if (!outcome.success) {
        return { allowed: false, retryAfter: options.windowSeconds };
      }
    }
  }

  // 2. Strongly-consistent Durable Object coordinator if bound
  if (options.distributed && bindings.RATE_LIMITER) {
    const id = bindings.RATE_LIMITER.idFromName(options.key);
    const stub = bindings.RATE_LIMITER.get(id);
    const res = await stub.fetch("https://rate-limiter.internal/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        maxRequests: options.maxRequests,
        windowSeconds: options.windowSeconds,
      }),
    });
    if (res.ok) {
      return (await res.json()) as { allowed: boolean; retryAfter: number };
    }
  }

  // 3. Distributed D1 counter when DB is available (shared across Workers & local tests)
  if (options.distributed && bindings.DB && typeof bindings.DB.prepare === "function") {
    try {
      return await checkD1RateLimit(
        bindings.DB,
        options.key,
        options.maxRequests,
        options.windowSeconds,
      );
    } catch {
      /* fallback safely to isolate memory if DB unavailable */
    }
  }

  // 4. Local isolate fallback for lightweight routes/dev when bindings absent
  return checkMemoryRateLimit(
    options.key,
    options.maxRequests,
    options.windowSeconds,
  );
}

export function rateLimitMiddleware(options: {
  bucket: string;
  bindingName?: RateLimitBindingKey;
  maxRequests: number;
  windowSeconds: number;
  distributed?: boolean;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const rawIp = extractSafeClientIp(c);
    const ipHash = await hashClientIp(rawIp);
    const key = `${options.bucket}:${ipHash}`;

    const result = await checkCloudflareOrDistributedLimit(c.env, {
      bindingName: options.bindingName,
      key,
      maxRequests: options.maxRequests,
      windowSeconds: options.windowSeconds,
      distributed: options.distributed ?? true,
    });

    if (!result.allowed) {
      c.header("Retry-After", String(result.retryAfter));
      console.warn(
        JSON.stringify({
          level: "warn",
          event: "rate_limit_rejected",
          bucket: options.bucket,
          requestId: c.get("requestId") || "unknown",
        }),
      );
      if (c.env.DB && typeof c.env.DB.prepare === "function") {
        await recordAuditSafe(c, createDb(c.env.DB), {
          action: "security.rate_limited",
          resourceType: "rate_limit_bucket",
          resourceId: options.bucket,
          result: "denied",
          changes: { bucket: options.bucket, retryAfter: result.retryAfter },
        });
      }
      return fail(
        c,
        429,
        "RATE_LIMITED",
        "Too many requests. Please try again later.",
      );
    }

    await next();
  };
}
