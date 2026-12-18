import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "../types/env";

export function ok<T>(
  c: Context<AppEnv>,
  data: T,
  status: ContentfulStatusCode = 200,
  meta?: Record<string, unknown>,
  cacheControl?: string,
) {
  if (cacheControl) {
    c.header("Cache-Control", cacheControl);
  }
  const body = meta ? { data, meta } : { data };
  return c.json(body, status);
}

export function fail(
  c: Context<AppEnv>,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  fields?: Record<string, string[]>,
) {
  c.header("Cache-Control", "no-store");
  return c.json(
    {
      error: {
        code,
        message,
        ...(fields ? { fields } : {}),
      },
      requestId: c.get("requestId") || "unknown",
    },
    status,
  );
}
