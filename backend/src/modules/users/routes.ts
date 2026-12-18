import { Hono } from "hono";
import { createDb } from "../../database/client";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import { normalizeRoleSlug } from "../auth/policy";
import {
  listActiveUsersWithRoles,
  listRolesWithPermissions,
} from "./repository";
import { createUserSchema, updateUserSchema } from "./schemas";
import {
  createStaffUserService,
  deleteStaffUserService,
  revokeTargetUserSessionsService,
  updateStaffUserService,
} from "./service";

const adminWriteLimit = rateLimitMiddleware({
  bucket: "admin-write",
  bindingName: "RL_ADMIN_WRITE",
  maxRequests: 60,
  windowSeconds: 60,
});

export function createUsersRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/roles", requirePermission("roles:read"), async (c) => {
    const db = createDb(c.env.DB);
    const data = await listRolesWithPermissions(db);
    return ok(c, data, 200, undefined, "no-store");
  });

  router.get("/", requirePermission("users:read"), async (c) => {
    const db = createDb(c.env.DB);
    const rows = await listActiveUsersWithRoles(db);
    return ok(
      c,
      rows.map((row) => ({
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.roleSlug,
        canonicalRole: normalizeRoleSlug(row.roleSlug),
        roleName: row.roleName,
        isActive: row.isActive === 1,
        lastLoginAt: row.lastLoginAt,
        version: row.version,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      200,
      undefined,
      "no-store",
    );
  });

  router.post(
    "/",
    requirePermission("users:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const input = createUserSchema.parse(await c.req.json());
      const created = await createStaffUserService(c, c.get("staff")!, input);
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.patch(
    "/:id",
    requirePermission("users:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = updateUserSchema.parse(await c.req.json());
      const updated = await updateStaffUserService(
        c,
        c.get("staff")!,
        id,
        input,
      );
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/revoke-sessions",
    requirePermission("users:write"),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const result = await revokeTargetUserSessionsService(
        c,
        c.get("staff")!,
        id,
      );
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id",
    requirePermission("users:write"),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const result = await deleteStaffUserService(c, c.get("staff")!, id);
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  return router;
}
