import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/env";

export const requestIdMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header("X-Request-Id");
  const requestId =
    incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)
      ? incoming
      : crypto.randomUUID();
  c.set("requestId", requestId);
  c.set("staff", null);
  await next();
  c.header("X-Request-Id", requestId);
};
