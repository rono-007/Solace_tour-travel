import type { ErrorHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import {
  SecurityConfigurationError,
  StorageConfigurationError,
} from "../config/env";
import { MediaValidationError } from "../services/storage/validation";
import type { AppEnv } from "../types/env";
import { AppError, RateLimitError } from "../utils/errors";
import { fail } from "../utils/response";

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof RateLimitError) {
    c.header("Retry-After", String(err.retryAfterSeconds));
    return fail(c, 429, err.code, err.message);
  }

  if (err instanceof AppError) {
    return fail(
      c,
      err.status as ContentfulStatusCode,
      err.code,
      err.message,
      err.fields,
    );
  }

  if (err instanceof MediaValidationError) {
    return fail(c, 422, "MEDIA_VALIDATION_ERROR", err.message);
  }

  if (err instanceof StorageConfigurationError) {
    return fail(c, 503, "STORAGE_UNAVAILABLE", err.message);
  }

  if (err instanceof SecurityConfigurationError) {
    return fail(c, 503, "SECURITY_MISCONFIGURED", err.message);
  }

  if (err instanceof ZodError) {
    const fields: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const path = issue.path.join(".") || "_root";
      const list = fields[path] || [];
      list.push(issue.message);
      fields[path] = list;
    }
    return fail(
      c,
      422,
      "VALIDATION_ERROR",
      "Please check the submitted fields.",
      fields,
    );
  }

  if (err instanceof SyntaxError) {
    return fail(c, 400, "INVALID_JSON", "Malformed JSON request body.");
  }

  // Never log PII or secrets; emit only requestId and safe error name
  console.error(
    JSON.stringify({
      level: "error",
      requestId: c.get("requestId") || "unknown",
      errorName: err instanceof Error ? err.name : "UnknownError",
    }),
  );

  return fail(
    c,
    500,
    "INTERNAL_ERROR",
    "An unexpected error occurred. Please try again.",
  );
};
