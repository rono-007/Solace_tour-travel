import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/env";

export const securityHeadersMiddleware: MiddlewareHandler<AppEnv> = async (
  c,
  next,
) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );
  c.header("Cross-Origin-Opener-Policy", "same-origin");

  const path = c.req.path;
  if (path === "/api/v1/docs") {
    c.header(
      "Content-Security-Policy",
      "default-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data:;",
    );
  } else if (path === "/api/v1/admin/login") {
    c.header(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    );
  } else if (!path.startsWith("/api/v1/media/")) {
    c.header(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'",
    );
  }

  if (c.env.ENVIRONMENT === "production" || c.env.ENVIRONMENT === "staging") {
    c.header(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload",
    );
  }
};
