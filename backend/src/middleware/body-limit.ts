import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/env";
import { fail } from "../utils/response";

export function bodyLimitMiddleware(maxBytes: number): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const contentLengthHeader = c.req.header("Content-Length");
    if (contentLengthHeader) {
      const len = Number(contentLengthHeader);
      if (Number.isFinite(len) && len > maxBytes) {
        return fail(
          c,
          413,
          "PAYLOAD_TOO_LARGE",
          `Request body exceeds the maximum allowed size of ${maxBytes} bytes.`,
        );
      }
    }
    await next();
  };
}
