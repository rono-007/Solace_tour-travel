import type { Context } from "hono";
import type { AppDatabase } from "../../database/client";
import type { AppEnv } from "../../types/env";
import { hashClientIp } from "../../utils/crypto";
import { insertAuditLog } from "./repository";

export async function recordAudit(
  c: Context<AppEnv>,
  db: AppDatabase,
  params: {
    action: string;
    resourceType: string;
    resourceId: string;
    changes?: Record<string, unknown>;
  },
) {
  const staff = c.get("staff");
  const rawIp =
    c.req.header("CF-Connecting-IP") ||
    c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "";
  const ipHash = await hashClientIp(rawIp);

  await insertAuditLog(db, {
    id: crypto.randomUUID(),
    actorId: staff?.id ?? null,
    actorEmail: staff?.email ?? "system",
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    changesJson: JSON.stringify(params.changes ?? {}),
    requestId: c.get("requestId") || "unknown",
    ipHash,
  });
}
