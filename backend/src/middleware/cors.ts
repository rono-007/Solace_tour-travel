import type { MiddlewareHandler } from "hono";
import { isNonDevEnvironment, parseAllowedOrigins } from "../config/env";
import type { AppEnv } from "../types/env";
import { fail } from "../utils/response";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const corsMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header("Origin")?.replace(/\/$/, "");
  const allowed = parseAllowedOrigins(c.env);
  const restrictedEnv = isNonDevEnvironment(c.env);

  c.header("Vary", "Origin");

  if (origin) {
    const requestOrigin = new URL(c.req.url).origin;
    const isSameOrigin = origin === requestOrigin;
    const isAllowed =
      isSameOrigin ||
      (allowed.has(origin) && (!restrictedEnv || origin.startsWith("https://")));
    if (!isAllowed) {
      if (!SAFE_METHODS.has(c.req.method) || c.req.method === "OPTIONS") {
        return fail(c, 403, "FORBIDDEN_ORIGIN", "Request origin is not allowed.");
      }
    } else if (!isSameOrigin) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Access-Control-Allow-Credentials", "true");
      c.header(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      );
      c.header(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, Idempotency-Key, CF-Access-Jwt-Assertion, CF-Turnstile-Response, X-Request-Id",
      );
      c.header("Access-Control-Max-Age", "600");
    }
  }

  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }

  await next();
};
