import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/env";
import { BadRequestError, PayloadTooLargeError } from "../utils/errors";

const METHODS_WITHOUT_BODY = new Set(["GET", "HEAD", "OPTIONS"]);

export function bodyLimitMiddleware(maxBytes: number): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (METHODS_WITHOUT_BODY.has(c.req.method)) {
      await next();
      return;
    }

    const contentLengthHeader = c.req.header("Content-Length");
    if (contentLengthHeader !== undefined) {
      const len = Number(contentLengthHeader);
      if (!Number.isFinite(len) || len < 0) {
        throw new BadRequestError("Invalid Content-Length header.");
      }
      if (len > maxBytes) {
        throw new PayloadTooLargeError(maxBytes);
      }
    }

    // Enforce actual streamed byte limit even for chunked requests or spoofed headers
    if (c.req.raw.body) {
      const reader = c.req.raw.clone().body?.getReader();
      if (reader) {
        let totalBytes = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              totalBytes += value.byteLength;
              if (totalBytes > maxBytes) {
                await reader.cancel();
                throw new PayloadTooLargeError(maxBytes);
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
      }
    }

    await next();
  };
}
