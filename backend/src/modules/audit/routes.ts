import { Hono } from "hono";
import { z } from "zod";
import { createDb } from "../../database/client";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import { paginationQuerySchema } from "../../utils/pagination";
import { ok } from "../../utils/response";
import { parseJsonSafe } from "../../utils/slug";
import { listAuditLogs } from "./repository";

const querySchema = paginationQuerySchema.extend({
  resourceType: z.string().trim().max(60).optional(),
  action: z.string().trim().max(60).optional(),
  actorEmail: z.string().trim().max(254).optional(),
});

export function createAuditRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff, requirePermission("audit:read"));

  router.get("/", async (c) => {
    const query = querySchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const rows = await listAuditLogs(db, {
      resourceType: query.resourceType,
      action: query.action,
      actorEmail: query.actorEmail,
      limit: query.limit,
      offset,
    });

    const items = rows.map((row) => ({
      id: row.id,
      actorId: row.actorId,
      actorEmail: row.actorEmail,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      changes: parseJsonSafe<Record<string, unknown>>(row.changesJson, {}),
      requestId: row.requestId,
      createdAt: row.createdAt,
    }));

    return ok(c, items, 200, { page: query.page, limit: query.limit }, "no-store");
  });

  return router;
}
