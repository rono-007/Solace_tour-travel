import type { Context } from "hono";
import type { AppDatabase } from "../../database/client";
import type { AppEnv } from "../../types/env";
import { hashClientIp } from "../../utils/crypto";
import { insertAuditLog, type AuditResult } from "./repository";

const REDACTED_KEY_REGEX =
  /(secret|token|password|api[_-]?key|authorization|cookie|jwt|contactEmail|contactName|email|phone|notes|bodyText|payload|message|clientIp|ipAddress)/i;

export function redactAuditValue(key: string, value: unknown, depth = 0): unknown {
  if (REDACTED_KEY_REGEX.test(key)) {
    return "[REDACTED]";
  }
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > 200 ? `${value.slice(0, 197)}...` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (depth >= 3) {
    return "[TRUNCATED]";
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactAuditValue(key, item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactAuditValue(k, v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function sanitizeAuditChanges(
  changes: Record<string, unknown> | undefined,
): string {
  if (!changes) return "{}";
  const redacted = redactAuditValue("changes", changes) as Record<
    string,
    unknown
  >;
  return JSON.stringify(redacted);
}

export function extractSafeClientIp(c: Context<AppEnv>): string {
  const env = c.env.ENVIRONMENT || "development";
  const cfIp = c.req.header("CF-Connecting-IP")?.trim();
  if (cfIp) return cfIp;
  if (env === "development") {
    return (
      c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() || "127.0.0.1"
    );
  }
  return "unknown";
}

export async function recordAudit(
  c: Context<AppEnv>,
  db: AppDatabase,
  params: {
    action: string;
    resourceType: string;
    resourceId: string;
    result?: AuditResult;
    actorId?: string | null;
    actorEmail?: string;
    actorRole?: string;
    changes?: Record<string, unknown>;
  },
) {
  const staff = c.get("staff");
  const rawIp = extractSafeClientIp(c);
  const ipHash = await hashClientIp(rawIp);

  await insertAuditLog(db, {
    id: crypto.randomUUID(),
    actorId: params.actorId !== undefined ? params.actorId : (staff?.id ?? null),
    actorEmail: params.actorEmail ?? staff?.email ?? "system",
    actorRole: params.actorRole ?? staff?.canonicalRole ?? staff?.role ?? "system",
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    result: params.result ?? "success",
    changesJson: sanitizeAuditChanges(params.changes),
    requestId: c.get("requestId") || "unknown",
    ipHash,
  });
}

export async function recordAuditSafe(
  c: Context<AppEnv>,
  db: AppDatabase,
  params: Parameters<typeof recordAudit>[2],
) {
  try {
    await recordAudit(c, db, params);
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "warn",
        event: "audit_write_failed",
        requestId: c.get("requestId") || "unknown",
        action: params.action,
        errorName: err instanceof Error ? err.name : "UnknownError",
      }),
    );
  }
}
