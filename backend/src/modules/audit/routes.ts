import { Hono } from "hono";
import { createDb } from "../../database/client";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { mapAuditLogRow } from "./mapper";
import { listAuditLogs } from "./repository";
import { auditQuerySchema } from "./schemas";

export function createAuditRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff, requirePermission("audit:read"));

  router.get("/", async (c) => {
    const query = auditQuerySchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const rows = await listAuditLogs(db, {
      resourceType: query.resourceType,
      action: query.action,
      actorEmail: query.actorEmail,
      result: query.result,
      limit: query.limit,
      offset,
    });

    return ok(
      c,
      rows.map(mapAuditLogRow),
      200,
      { page: query.page, limit: query.limit },
      "no-store",
    );
  });

  return router;
}
